import { Router, type Request, type Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { getVerifiedAccount, type AccountRouteDependencies } from "./account-routes";
import {
  browseListings,
  cancelListing,
  createMealOffer,
  createRahmanTable,
  createSeatOffer,
  createVolunteerRole,
  getPublicRahmanTable,
  getHostInbox,
  getOwnerListings,
  getRequesterBookings,
  getVolunteerRoles,
  ListingError,
  updateListing,
  updateRahmanServiceStatus,
  updateVolunteerRole,
} from "./listing-service";
import { BookingError, createBooking, transitionBooking } from "./booking-service";
import {
  geocodeExactAddress,
  resolveApproximateLocation,
  resolveExactLocation,
} from "./location-resolver";
import {
  resolveLocalSunsetTime,
  SunsetResolutionError,
  type SunsetLookupInput,
} from "./sunset-service";
import { getDashboardAreaOptions, getPublishedTotals } from "./dashboard-service";

interface MarketplaceDependencies extends AccountRouteDependencies {
  pool: Pool;
  resolveSeatSunsetTime?: (input: SunsetLookupInput) => Promise<string>;
}

const locationLookupWindows = new Map<string, { startedAt: number; count: number }>();
let lastLocationLookupAt = 0;

function locationLookupWaitSeconds(ip: string): number {
  const now = Date.now();
  if (now - lastLocationLookupAt < 1000) return 1;
  const current = locationLookupWindows.get(ip);
  if (!current || now - current.startedAt >= 60_000) {
    locationLookupWindows.set(ip, { startedAt: now, count: 1 });
    lastLocationLookupAt = now;
    if (locationLookupWindows.size > 1000) {
      for (const [key, value] of locationLookupWindows) {
        if (now - value.startedAt >= 60_000) locationLookupWindows.delete(key);
      }
    }
    return 0;
  }
  if (current.count >= 20) return Math.max(1, Math.ceil((60_000 - (now - current.startedAt)) / 1000));
  current.count += 1;
  lastLocationLookupAt = now;
  return 0;
}

const resolveLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  language: z.enum(["en", "ar"]).default("en"),
}).strict();

const geocodeExactAddressSchema = z.object({
  streetAddress: z.string().trim().min(1).max(240),
  city: z.string().trim().min(1).max(120),
  region: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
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

const dashboardEventDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    if (year < 1900) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.toISOString().slice(0, 10) === value;
  }, "Choose a valid event-local date.");

const dashboardAreaOptionsQuerySchema = z.object({
  eventDate: dashboardEventDateSchema.optional(),
  countryCode: z.string().regex(/^[a-zA-Z]{2}$/).transform((value) => value.toUpperCase()),
}).strict();

const dashboardTotalsQuerySchema = z.object({
  eventDate: dashboardEventDateSchema.optional(),
  countryCode: z.string().regex(/^[a-zA-Z]{2}$/).transform((value) => value.toUpperCase()).optional(),
  areaPlaceIds: z.array(z.string().trim().min(1).max(200)).max(100),
}).strict().superRefine((value, context) => {
  if (value.areaPlaceIds.length > 0 && !value.countryCode) {
    context.addIssue({
      code: "custom",
      path: ["countryCode"],
      message: "A country code is required when filtering areas.",
    });
  }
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

const volunteerRoleSchema = z.object({
  title: z.string().trim().min(1).max(100),
  duties: z.string().trim().min(1).max(1000),
  shiftStart: z.string().refine(isValidClockTime, "Choose a valid shift start time."),
  shiftEnd: z.string().refine(isValidClockTime, "Choose a valid shift end time."),
  slotCapacity: z.number().int().min(1).max(100),
}).strict().refine(
  (value) => value.shiftEnd > value.shiftStart,
  "Shift end time must be after shift start time.",
);

const volunteerRoleUpdateSchema = z.object({
  status: z.enum(["open", "closed"]).optional(),
  slotCapacity: z.number().int().min(1).max(100).optional(),
}).strict().refine(
  (value) => value.status !== undefined || value.slotCapacity !== undefined,
  "Provide a role status or slot capacity to update.",
);

const rahmanTableSchema = baseListingSchema.extend({
  tableName: z.string().trim().min(2).max(120),
  description: z.string().trim().min(1).max(2000),
  placeName: z.string().trim().min(2).max(240),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  expectedWalkInCount: z.number().int().min(1).max(10000),
  volunteerRoles: z.array(volunteerRoleSchema).max(12).optional(),
}).strict();

const editSchema = z.object({
  capacity: z.number().int().min(1).max(10000).optional(),
  audience: z.enum(["everyone", "families", "women", "men"]).optional(),
  householdDetails: z.string().trim().max(1000).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  tableName: z.string().trim().min(2).max(120).optional(),
  tableDescription: z.string().trim().min(1).max(2000).optional(),
  foodDetails: z.string().trim().min(1).max(2000).optional(),
  dietaryDetails: z.string().trim().max(1000).optional(),
  allergens: z.string().trim().max(1000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

const bookingInputSchema = z.object({
  quantity: z.number().int().min(1).max(30),
  groupAdults: z.number().int().min(1).max(20).default(1),
  groupChildren: z.number().int().min(0).max(20).default(0),
  note: z.string().trim().max(1000).default(""),
  volunteerRoleId: z.string().uuid().optional(),
  confirmVolunteerRole: z.boolean().optional(),
}).strict().superRefine((input, context) => {
  if (input.volunteerRoleId) {
    if (input.quantity !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Volunteer applications must have quantity one.",
      });
    }
    if (input.confirmVolunteerRole !== true) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Confirm the selected volunteer role and shift.",
      });
    }
  } else if (input.confirmVolunteerRole !== undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A volunteer role must be selected.",
    });
  }
});

const counterofferSchema = z.object({
  quantity: z.number().int().min(1).max(30),
}).strict();

const rahmanStatusSchema = z.object({
  serviceStatus: z.enum(["serving", "full"]),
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

  router.get("/dashboard-areas", async (request, response) => {
    const parsed = dashboardAreaOptionsQuerySchema.safeParse({
      eventDate: request.query.eventDate,
      countryCode: request.query.countryCode,
    });
    if (!parsed.success) {
      return sendValidationError(response, "Choose a valid country and optional event-local date.");
    }
    try {
      const areas = await getDashboardAreaOptions(dependencies.pool, parsed.data);
      response.set("Cache-Control", "no-store").json({ areas });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.get("/dashboard-totals", async (request, response) => {
    const rawAreaIds = request.query.areaPlaceId;
    const areaPlaceIds = rawAreaIds === undefined
      ? []
      : Array.isArray(rawAreaIds)
        ? rawAreaIds
        : [rawAreaIds];
    const parsed = dashboardTotalsQuerySchema.safeParse({
      eventDate: request.query.eventDate,
      countryCode: request.query.countryCode,
      areaPlaceIds,
    });
    if (!parsed.success) {
      return sendValidationError(response, "Choose a valid event-local date, country, and area filter.");
    }
    try {
      const totals = await getPublishedTotals(dependencies.pool, parsed.data);
      response.set("Cache-Control", "no-store").json({
        eventDate: parsed.data.eventDate ?? null,
        countryCode: parsed.data.countryCode ?? null,
        areaPlaceIds: parsed.data.areaPlaceIds,
        totals,
      });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.get("/", async (request, response) => {
    try {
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

  router.get("/:listingId", async (request, response) => {
    try {
      const listing = await getPublicRahmanTable(dependencies.pool, request.params.listingId);
      if (!listing) {
        return response.status(404).json({
          code: "listing_not_found",
          error: "This Rahman table could not be found.",
        });
      }
      response.json({ listing });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.get("/:listingId/volunteer-roles", async (request, response) => {
    try {
      const roles = await getVolunteerRoles(dependencies.pool, request.params.listingId);
      response.json({ roles });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/:listingId/volunteer-roles", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = volunteerRoleSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(
          response,
          parsed.error.issues[0]?.message || "Check the volunteer role details and shift times.",
        );
      }
      const created = await createVolunteerRole(
        dependencies.pool,
        account.account.id,
        request.params.listingId,
        parsed.data,
      );
      response.status(201).json(created);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.patch("/:listingId/volunteer-roles/:roleId", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = volunteerRoleUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(
          response,
          parsed.error.issues[0]?.message || "Provide a valid volunteer role update.",
        );
      }
      await updateVolunteerRole(
        dependencies.pool,
        account.account.id,
        request.params.listingId,
        request.params.roleId,
        parsed.data,
      );
      response.json({ updated: true });
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/resolve-location", async (request, response) => {
    try {
      const parsed = resolveLocationSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(response, "Provide valid approximate coordinates.");
      }
      const waitSeconds = locationLookupWaitSeconds(request.ip || request.socket.remoteAddress || "unknown");
      if (waitSeconds > 0) {
        response.setHeader("Retry-After", String(waitSeconds));
        return response.status(429).json({
          code: "location_lookup_rate_limited",
          error: "Too many location lookups. Please wait a minute and try again.",
        });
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

  router.post("/resolve-exact-location", async (request, response) => {
    try {
      const parsed = resolveLocationSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(response, "Provide valid coordinates.");
      }
      const waitSeconds = locationLookupWaitSeconds(request.ip || request.socket.remoteAddress || "unknown");
      if (waitSeconds > 0) {
        response.setHeader("Retry-After", String(waitSeconds));
        return response.status(429).json({
          code: "location_lookup_rate_limited",
          error: "Too many location lookups. Please wait a moment and try again.",
        });
      }
      const resolved = await resolveExactLocation(
        parsed.data.latitude,
        parsed.data.longitude,
        parsed.data.language,
      );
      if (!resolved) {
        return response.status(502).json({
          code: "location_lookup_failed",
          error: "We could not turn your device location into a street address. Please enter the address manually.",
        });
      }
      response.json(resolved);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.post("/geocode-exact-address", async (request, response) => {
    try {
      const parsed = geocodeExactAddressSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendValidationError(response, "Enter a street address, city, administrative region, and country.");
      }
      const waitSeconds = locationLookupWaitSeconds(request.ip || request.socket.remoteAddress || "unknown");
      if (waitSeconds > 0) {
        response.setHeader("Retry-After", String(waitSeconds));
        return response.status(429).json({
          code: "location_lookup_rate_limited",
          error: "Too many location lookups. Please wait a moment and try again.",
        });
      }
      const resolved = await geocodeExactAddress(parsed.data);
      if (!resolved) {
        return response.status(404).json({
          code: "address_not_found",
          error: "We could not find this address. Add more detail or check the spelling.",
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

  router.post("/rahman", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = rahmanTableSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response, "Check the Rahman table details and location.");
      const created = await createRahmanTable(
        dependencies.pool,
        account.account.id,
        parsed.data,
      );
      response.status(201).json(created);
    } catch (error) {
      sendMarketplaceError(error, response);
    }
  });

  router.patch("/:listingId/service-status", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = rahmanStatusSchema.safeParse(request.body);
      if (!parsed.success) return sendValidationError(response, "Choose serving or full.");
      await updateRahmanServiceStatus(
        dependencies.pool,
        account.account.id,
        request.params.listingId,
        parsed.data.serviceStatus,
      );
      response.json({ updated: true });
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
