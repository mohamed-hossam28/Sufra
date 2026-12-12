import { Router, type Request, type Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { getVerifiedAccount, type AccountRouteDependencies } from "./account-routes";
import {
  browseListings,
  cancelListing,
  createMealOffer,
  createSeatOffer,
  getHostInbox,
  getOwnerListings,
  getRequesterBookings,
  ListingError,
  updateListing,
} from "./listing-service";
import { BookingError, createBooking, transitionBooking } from "./booking-service";
import { resolveApproximateLocation } from "./location-resolver";
import {
  resolveLocalSunsetTime,
  SunsetResolutionError,
  type SunsetLookupInput,
} from "./sunset-service";

interface MarketplaceDependencies extends AccountRouteDependencies {
  pool: Pool;
  resolveSeatSunsetTime?: (input: SunsetLookupInput) => Promise<string>;
}

const resolveLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  language: z.enum(["en", "ar"]).default("en"),
}).strict();

function isValidClockTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60;
}

const baseListingSchema = z.object({
  areaPlaceId: z.string().trim().min(1).max(200),
  areaName: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(120),
  countryCode: z.string().trim().regex(/^[a-zA-Z]{2}$/),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeZone: z.string().trim().min(1).max(100),
});

const seatOfferSchema = baseListingSchema.extend({
  capacity: z.number().int().min(1).max(30),
  audience: z.enum(["everyone", "families", "women", "men"]),
  householdDetails: z.string().trim().min(1).max(1000),
  description: z.string().trim().min(1).max(2000),
}).strict();

const mealOfferSchema = baseListingSchema.extend({
  capacity: z.number().int().min(1).max(100),
  pickupTime: z.string().refine(
    (time) => isValidClockTime(time) && time < "23:59",
    "Choose a valid pickup time before 11:59 PM.",
  ),
  foodDetails: z.string().trim().min(1).max(2000),
  dietaryDetails: z.string().trim().max(1000),
  allergens: z.string().trim().max(1000),
}).strict();

const editSchema = z.object({
  capacity: z.number().int().min(1).max(100).optional(),
  audience: z.enum(["everyone", "families", "women", "men"]).optional(),
  householdDetails: z.string().trim().max(1000).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  foodDetails: z.string().trim().min(1).max(2000).optional(),
  dietaryDetails: z.string().trim().max(1000).optional(),
  allergens: z.string().trim().max(1000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

const bookingInputSchema = z.object({
  quantity: z.number().int().min(1).max(30),
  groupAdults: z.number().int().min(1).max(20).default(1),
  groupChildren: z.number().int().min(0).max(20).default(0),
  note: z.string().trim().max(1000).default(""),
}).strict();

const counterofferSchema = z.object({
  quantity: z.number().int().min(1).max(30),
}).strict();

async function accountForRequest(
  dependencies: MarketplaceDependencies,
  request: Request,
  response: Response,
) {
  const userId = dependencies.getUserId(request);
  if (!userId) {
    response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
    return null;
  }
  const account = await getVerifiedAccount(dependencies, userId);
  if (!account) {
    response.status(403).json({ code: "email_unverified", error: "Verify your email to continue." });
    return null;
  }
  return account;
}

function sendMarketplaceError(error: unknown, response: Response): void {
  if (error instanceof ListingError || error instanceof BookingError) {
    response.status(error.status).json({ code: error.code, error: error.message });
    return;
  }
  if (error instanceof SunsetResolutionError) {
    response.status(422).json({ code: "sunset_unavailable", error: error.message });
    return;
  }
  console.error("Marketplace request failed", error instanceof Error ? error.message : "unknown error");
  response.status(500).json({
    code: "marketplace_request_failed",
    error: "We could not complete this marketplace action. Please try again.",
  });
}

function sendValidationError(response: Response, message = "Check the submitted offer details."): void {
  response.status(400).json({ code: "invalid_input", error: message });
}

function internalEndTimeAfter(time: string, minutes = 60): string {
  const [hours, minute] = time.split(":").map(Number);
  const totalMinutes = Math.min(hours * 60 + minute + minutes, 23 * 60 + 59);
  if (totalMinutes <= hours * 60 + minute) {
    throw new ListingError("The event end time could not be calculated.", 400, "invalid_schedule");
  }
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

export function createListingsRouter(dependencies: MarketplaceDependencies) {
  const router = Router();

  router.get("/", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      response.json({ listings: await browseListings(dependencies.pool) });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.get("/mine", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      response.json({ listings: await getOwnerListings(dependencies.pool, account.account.id) });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/resolve-location", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = resolveLocationSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(response, "Provide valid approximate coordinates.");
      }
      const resolved = await resolveApproximateLocation(
        parsed.data.latitude,
        parsed.data.longitude,
        parsed.data.language,
      );
      if (!resolved) {
        return response.status(502).json({
          code: "location_lookup_failed",
          error: "We could not determine your neighborhood automatically. Please enter it manually.",
        });
      }
      response.json(resolved);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/seats", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = seatOfferSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response);
      const startTime = await (dependencies.resolveSeatSunsetTime ?? resolveLocalSunsetTime)({
        areaName: parsed.data.areaName,
        city: parsed.data.city,
        countryCode: parsed.data.countryCode,
        eventDate: parsed.data.eventDate,
        timeZone: parsed.data.timeZone,
      });
      const created = await createSeatOffer(dependencies.pool, account.account.id, {
        ...parsed.data,
        startTime,
        endTime: internalEndTimeAfter(startTime),
      });
      response.status(201).json(created);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/meals", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = mealOfferSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response);
      const created = await createMealOffer(dependencies.pool, account.account.id, {
        ...parsed.data,
        startTime: parsed.data.pickupTime,
        endTime: internalEndTimeAfter(parsed.data.pickupTime),
      });
      response.status(201).json(created);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/:listingId/bookings", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = bookingInputSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response, "Check the quantity and group details.");
      const booking = await createBooking(
        dependencies.pool,
        account.account.id,
        request.params.listingId,
        parsed.data,
      );
      response.status(201).json(booking);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.patch("/:listingId", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = editSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response, "Only offer details and capacity can be edited.");
      await updateListing(dependencies.pool, account.account.id, request.params.listingId, parsed.data);
      response.json({ updated: true });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/:listingId/cancel", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      await cancelListing(dependencies.pool, account.account.id, request.params.listingId);
      response.json({ cancelled: true });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  return router;
}

export function createBookingsRouter(dependencies: MarketplaceDependencies) {
  const router = Router();

  router.get("/mine", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      response.json({ bookings: await getRequesterBookings(dependencies.pool, account.account.id) });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.get("/host-inbox", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      response.json({ bookings: await getHostInbox(dependencies.pool, account.account.id) });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/:bookingId/:action", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const action = request.params.action;
      const supportedActions = [
        "accept",
        "decline",
        "withdraw",
        "counteroffer",
        "accept-counteroffer",
        "decline-counteroffer",
        "cancel",
      ] as const;
      if (!supportedActions.includes(action as (typeof supportedActions)[number])) {
        return response.status(404).json({ code: "unknown_action", error: "Booking action not found." });
      }
      let quantity: number | undefined;
      if (action === "counteroffer") {
        const parsed = counterofferSchema.safeParse(request.body);
        if (!parsed.success) return sendValidationError(response, "Choose a valid counteroffer quantity.");
        quantity = parsed.data.quantity;
      }
      const result = await transitionBooking(
        dependencies.pool,
        account.account.id,
        request.params.bookingId,
        action as (typeof supportedActions)[number],
        quantity,
      );
      response.json(result);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  return router;
}
