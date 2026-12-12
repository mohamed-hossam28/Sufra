import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { after, test } from "node:test";
import type { Pool } from "pg";
import type { ClerkIdentity } from "./account-routes";
import { createBookingsRouter, createListingsRouter } from "./marketplace-routes";
import { ensureAccountForIdentity } from "./account-service";
import { pool } from "./db";
import { calculateLocalSunsetTime } from "./sunset-service";

interface TestUser {
  clerkUserId: string;
  accountId: string;
  identity: ClerkIdentity;
}

interface TestApi {
  url: string;
  server: Server;
}

const servers: Server[] = [];

after(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        ),
    ),
  );
  await pool.end();
});

async function createUser(): Promise<TestUser> {
  const sessionSecret = process.env.SESSION_SECRET;
  assert.ok(sessionSecret, "SESSION_SECRET is required for PostgreSQL marketplace tests.");
  const clerkUserId = `marketplace-test-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const account = await ensureAccountForIdentity(pool, { clerkUserId, verifiedEmail: email }, sessionSecret);
  await pool.query(
    `update accounts
     set gender = 'woman', profile_status = 'student', adult_confirmed_at = now()
     where id = $1`,
    [account.id],
  );
  return {
    clerkUserId,
    accountId: account.id,
    identity: { clerkUserId, primaryEmail: email, emailVerified: true },
  };
}

async function startApi(
  users: TestUser[],
  resolveSeatSunsetTime: (input: { eventDate: string; timeZone: string }) => Promise<string> =
    async () => "23:58",
): Promise<TestApi> {
  const identities = new Map(users.map((user) => [user.clerkUserId, user.identity]));
  const app = express();
  app.use(express.json());
  const dependencies = {
    pool: pool as unknown as Pool,
    sessionSecret: process.env.SESSION_SECRET,
    getUserId: (request: express.Request) => request.header("x-test-user") ?? null,
    getIdentity: async (clerkUserId: string) => {
      const identity = identities.get(clerkUserId);
      if (!identity) throw new Error("Unknown test identity.");
      return identity;
    },
    resolveSeatSunsetTime,
  };
  app.use("/api/listings", createListingsRouter(dependencies));
  app.use("/api/bookings", createBookingsRouter(dependencies));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  servers.push(server);
  return { url: `http://127.0.0.1:${address.port}`, server };
}

async function api<T>(
  app: TestApi,
  user: TestUser,
  path: string,
  body?: unknown,
  method?: string,
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${app.url}${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      "x-test-user": user.clerkUserId,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: await response.json() as T };
}

function eventScheduleFor(start: Date) {
  return {
    areaPlaceId: `test-place-${randomUUID()}`,
    areaName: "Moqattam",
    city: "Cairo",
    countryCode: "EG",
    eventDate: start.toISOString().slice(0, 10),
    timeZone: "UTC",
  };
}

function eventSchedule(minutesAhead: number) {
  return eventScheduleFor(new Date(Date.now() + minutesAhead * 60_000));
}

async function publishSeat(app: TestApi, host: TestUser, capacity: number, minutesAhead = 60) {
  const result = await api<{ id: string }>(
    app,
    host,
    "/api/listings/seats",
    {
      ...eventSchedule(minutesAhead),
      capacity,
      audience: "everyone",
      householdDetails: "A welcoming family home.",
      description: "Freshly prepared iftar in an approximate neighborhood.",
    },
  );
  assert.equal(result.status, 201);
  return result.data.id;
}

async function cleanup(users: TestUser[]): Promise<void> {
  const ids = users.map((user) => user.accountId);
  await pool.query(
    `delete from bookings
     where requester_account_id = any($1::uuid[])
        or listing_id in (select id from listing_registry where owner_account_id = any($1::uuid[]))`,
    [ids],
  );
  await pool.query("delete from listing_registry where owner_account_id = any($1::uuid[])", [ids]);
  await pool.query("delete from accounts where id = any($1::uuid[])", [ids]);
}

test("listing APIs publish distinct typed offers and guard description/capacity edits", async () => {
  const host = await createUser();
  const guest = await createUser();
  const app = await startApi([host, guest]);
  try {
    const shared = eventSchedule(45);
    const timedSeatPayload = {
      ...shared,
      startTime: "18:00",
      endTime: "20:00",
      capacity: 3,
      audience: "everyone",
      householdDetails: "A welcoming family home.",
      description: "Freshly prepared iftar in an approximate neighborhood.",
    };
    const legacyTimedSeat = await api<{ code: string }>(
      app,
      host,
      "/api/listings/seats",
      timedSeatPayload,
    );
    assert.equal(legacyTimedSeat.status, 400);

    const seat = await api<{ id: string }>(app, host, "/api/listings/seats", {
      ...shared,
      capacity: 3,
      audience: "families",
      householdDetails: "A family household.",
      description: "Three seats around a shared iftar table.",
    });
    const mealSchedule = new Date(Date.now() + 55 * 60_000);
    const meal = await api<{ id: string }>(app, host, "/api/listings/meals", {
      ...eventScheduleFor(mealSchedule),
      pickupTime: mealSchedule.toISOString().slice(11, 16),
      capacity: 5,
      foodDetails: "Rice, chicken, and soup.",
      dietaryDetails: "Nut-free option available.",
      allergens: "Contains dairy.",
    });
    assert.equal(seat.status, 201);
    assert.equal(meal.status, 201);
    assert.notEqual(seat.data.id, meal.data.id);

    const mine = await api<{ listings: Array<Record<string, unknown>> }>(app, host, "/api/listings/mine");
    assert.equal(mine.status, 200);
    assert.deepEqual(new Set(mine.data.listings.map((item) => item.type)), new Set(["seat", "meal"]));
    assert.ok(mine.data.listings.every((item) => item.host_public_code));
    assert.ok(mine.data.listings.every((item) => !("owner_account_id" in item)));
    const seatRecord = mine.data.listings.find((item) => item.id === seat.data.id);
    const mealRecord = mine.data.listings.find((item) => item.id === meal.data.id);
    assert.equal(seatRecord?.host_gender, "woman");
    assert.equal(seatRecord?.audience, "families");
    assert.equal(seatRecord?.household_details, "A family household.");
    assert.equal(new Date(String(seatRecord?.start_at)).toISOString().slice(11, 19), "23:58:00");
    assert.equal(new Date(String(seatRecord?.end_at)).toISOString().slice(11, 19), "23:59:00");
    assert.equal(mealRecord?.food_details, "Rice, chicken, and soup.");
    assert.equal(mealRecord?.allergens, "Contains dairy.");

    const booking = await api<{ id: string }>(app, guest, `/api/listings/${seat.data.id}/bookings`, {
      quantity: 2,
      groupAdults: 2,
      groupChildren: 0,
      note: "",
    });
    assert.equal(booking.status, 201);
    const browseAfterBooking = await api<{ listings: Array<{ id: string; available_quantity: number; published_capacity: number }> }>(
      app,
      guest,
      "/api/listings",
    );
    const seatAfterBooking = browseAfterBooking.data.listings.find((item) => item.id === seat.data.id);
    assert.equal(seatAfterBooking?.available_quantity, 1);
    assert.equal(seatAfterBooking?.published_capacity, 3);
    const mealBooking = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${meal.data.id}/bookings`,
      { quantity: 2, groupAdults: 1, groupChildren: 1, note: "" },
    );
    assert.equal(mealBooking.status, 201);

    const tooLow = await api<{ code: string }>(
      app,
      host,
      `/api/listings/${seat.data.id}`,
      { capacity: 1 },
      "PATCH",
    );
    assert.equal(tooLow.status, 409);
    assert.equal(tooLow.data.code, "capacity_below_commitments");
    const scheduleChange = await api<{ code: string }>(
      app,
      host,
      `/api/listings/${seat.data.id}`,
      { startTime: "20:00" },
      "PATCH",
    );
    assert.equal(scheduleChange.status, 400);
    const edit = await api<{ updated: boolean }>(
      app,
      host,
      `/api/listings/${seat.data.id}`,
      { capacity: 4, description: "Updated seat offer details." },
      "PATCH",
    );
    assert.equal(edit.status, 200);
    assert.equal((await api<{ cancelled: boolean }>(
      app,
      host,
      `/api/listings/${seat.data.id}/cancel`,
      {},
    )).status, 200);
    assert.equal((await api<{ id: string }>(
      app,
      host,
      `/api/listings/${seat.data.id}`,
      { capacity: 4 },
      "PATCH",
    )).status, 409);
  } finally {
    await cleanup([host, guest]);
  }
});

test("API serializes last-place races and the three-pending-request cap", async () => {
  const host = await createUser();
  const guestA = await createUser();
  const guestB = await createUser();
  const cappedGuest = await createUser();
  const app = await startApi([host, guestA, guestB, cappedGuest]);
  try {
    const lastSeat = await publishSeat(app, host, 1);
    const race = await Promise.all(
      [guestA, guestB].map((guest) =>
        api<{ code: string }>(app, guest, `/api/listings/${lastSeat}/bookings`, {
          quantity: 1,
          groupAdults: 1,
          groupChildren: 0,
          note: "",
        }),
      ),
    );
    assert.equal(race.filter((result) => result.status === 201).length, 1);
    assert.equal(race.filter((result) => result.status === 409 && result.data.code === "insufficient_capacity").length, 1);
    const winnerIndex = race.findIndex((result) => result.status === 201);
    const winner = [guestA, guestB][winnerIndex];
    assert.ok(winner);
    const duplicate = await api<{ code: string }>(
      app,
      winner,
      `/api/listings/${lastSeat}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.data.code, "booking_already_exists");

    const listingIds = await Promise.all([0, 1, 2, 3].map(() => publishSeat(app, host, 5)));
    const concurrent = await Promise.all(
      listingIds.map((listingId) =>
        api<{ id?: string; code?: string }>(app, cappedGuest, `/api/listings/${listingId}/bookings`, {
          quantity: 2,
          groupAdults: 1,
          groupChildren: 0,
          note: "",
        }),
      ),
    );
    assert.equal(concurrent.filter((result) => result.status === 201).length, 3);
    assert.equal(concurrent.filter((result) => result.status === 409 && result.data.code === "pending_request_limit").length, 1);
    const firstSuccessIndex = concurrent.findIndex((result) => result.status === 201);
    const firstSuccess = concurrent[firstSuccessIndex]?.data;
    assert.ok(firstSuccess?.id);
    const counteroffer = await api<{ status: string }>(
      app,
      host,
      `/api/bookings/${firstSuccess.id}/counteroffer`,
      { quantity: 1 },
    );
    assert.equal(counteroffer.data.status, "counteroffered");
    const previouslyBlocked = listingIds[concurrent.findIndex((result) => result.status === 409)];
    assert.ok(previouslyBlocked);
    const capStillFull = await api<{ code: string }>(
      app,
      cappedGuest,
      `/api/listings/${previouslyBlocked}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(capStillFull.status, 409);
    assert.equal(capStillFull.data.code, "pending_request_limit");
  } finally {
    await cleanup([host, guestA, guestB, cappedGuest]);
  }
});

test("public offer discovery is signed out while booking still requires a complete profile", async () => {
  const host = await createUser();
  const incomplete = await createUser();
  const unverified = await createUser();
  const app = await startApi([host, incomplete, unverified]);
  try {
    await pool.query(
      `update accounts set gender = null, profile_status = null, adult_confirmed_at = null
       where id = $1`,
      [incomplete.accountId],
    );
    unverified.identity.emailVerified = false;
    const listingId = await publishSeat(app, host, 2);

    const publicBrowse = await fetch(`${app.url}/api/listings`);
    assert.equal(publicBrowse.status, 200);
    const publicData = await publicBrowse.json() as { listings: Array<{ id: string }> };
    assert.ok(publicData.listings.some((listing) => listing.id === listingId));
    const unverifiedBrowse = await api<{ listings: Array<{ id: string }> }>(
      app,
      unverified,
      "/api/listings",
    );
    assert.equal(unverifiedBrowse.status, 200);
    assert.ok(unverifiedBrowse.data.listings.some((listing) => listing.id === listingId));
    const incompleteBrowse = await api<{ listings: Array<{ id: string }> }>(
      app,
      incomplete,
      "/api/listings",
    );
    assert.equal(incompleteBrowse.status, 200);
    assert.ok(incompleteBrowse.data.listings.some((listing) => listing.id === listingId));
    const incompleteBooking = await api<{ code: string }>(
      app,
      incomplete,
      `/api/listings/${listingId}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(incompleteBooking.status, 403);
    assert.equal(incompleteBooking.data.code, "profile_incomplete");
  } finally {
    await cleanup([host, incomplete, unverified]);
  }
});

test("Rahman tables publish public pins, remain walk-in only, and preserve direct canceled status", async () => {
  const host = await createUser();
  const guest = await createUser();
  const app = await startApi([host, guest]);
  try {
    const cairoSchedule = eventScheduleFor(new Date(Date.now() + 2 * 86_400_000));
    const clientTimedTable = await api<{ code: string }>(app, host, "/api/listings/rahman", {
      ...cairoSchedule,
      tableName: "Client-timed table",
      description: "A public walk-in iftar.",
      placeName: "Cairo",
      latitude: 30.0614,
      longitude: 31.3438,
      expectedWalkInCount: 20,
      startTime: "17:30",
      endTime: "20:00",
    });
    assert.equal(clientTimedTable.status, 400);
    const created = await api<{ id: string }>(app, host, "/api/listings/rahman", {
      ...cairoSchedule,
      tableName: "Nasr City Community Iftar",
      description: "Open walk-in iftar with water, dates, and a shared meal.",
      placeName: "Abbas El-Akkad Street, Nasr City, Cairo",
      latitude: 30.0614,
      longitude: 31.3438,
      expectedWalkInCount: 180,
    });
    const usTable = await api<{ id: string }>(app, host, "/api/listings/rahman", {
      ...cairoSchedule,
      areaPlaceId: "test-place-us-georgetown",
      areaName: "Georgetown",
      city: "Washington",
      countryCode: "US",
      tableName: "Georgetown Community Iftar",
      description: "A public walk-in iftar in Washington.",
      placeName: "Georgetown, Washington, DC",
      latitude: 38.9072,
      longitude: -77.0369,
      expectedWalkInCount: 70,
    });
    assert.equal(created.status, 201);
    assert.equal(usTable.status, 201);
    const seatId = await publishSeat(app, host, 2, 45);

    const publicBrowse = await fetch(`${app.url}/api/listings`);
    assert.equal(publicBrowse.status, 200);
    const { listings } = await publicBrowse.json() as {
      listings: Array<Record<string, unknown>>;
    };
    const table = listings.find((listing) => listing.id === created.data.id);
    const usListing = listings.find((listing) => listing.id === usTable.data.id);
    const seatListing = listings.find((listing) => listing.id === seatId);
    assert.ok(table);
    assert.ok(usListing);
    assert.ok(seatListing);
    assert.equal(table.type, "rahman");
    assert.equal(table.service_status, "upcoming");
    assert.equal(table.public_place_name, "Abbas El-Akkad Street, Nasr City, Cairo");
    assert.equal(table.latitude, 30.0614);
    assert.equal(table.longitude, 31.3438);
    assert.equal(table.expected_walk_in_count, 180);
    assert.equal(
      new Date(String(table.start_at)).toISOString().slice(11, 16),
      calculateLocalSunsetTime(cairoSchedule.eventDate, 30.0614, 31.3438, "UTC"),
    );
    assert.equal(new Date(String(table.end_at)).toISOString().slice(11, 16), "23:59");
    assert.equal(usListing.country_code, "US");
    assert.equal(usListing.city, "Washington");
    assert.equal(seatListing.latitude, null);
    assert.equal(seatListing.longitude, null);

    const booking = await api<{ code: string }>(
      app,
      guest,
      `/api/listings/${created.data.id}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(booking.status, 409);
    assert.equal(booking.data.code, "rahman_table_not_bookable");

    const prematureUpdate = await api<{ code: string }>(
      app,
      host,
      `/api/listings/${created.data.id}/service-status`,
      { serviceStatus: "full" },
      "PATCH",
    );
    assert.equal(prematureUpdate.status, 409);
    assert.equal(prematureUpdate.data.code, "service_not_started");

    await pool.query(
      `update listing_registry set event_date = $2, time_zone = 'UTC' where id = $1`,
      [created.data.id, new Date().toISOString().slice(0, 10)],
    );
    await pool.query(
      `update rahman_tables set serving_start = '00:00', serving_end = '23:59' where listing_id = $1`,
      [created.data.id],
    );
    const markFull = await api<{ updated: boolean }>(
      app,
      host,
      `/api/listings/${created.data.id}/service-status`,
      { serviceStatus: "full" },
      "PATCH",
    );
    assert.equal(markFull.status, 200);
    const fullBrowse = await fetch(`${app.url}/api/listings`);
    const fullData = await fullBrowse.json() as {
      listings: Array<{ id: string; service_status: string }>;
    };
    assert.equal(fullData.listings.find((listing) => listing.id === created.data.id)?.service_status, "full");
    const reopen = await api<{ updated: boolean }>(
      app,
      host,
      `/api/listings/${created.data.id}/service-status`,
      { serviceStatus: "serving" },
      "PATCH",
    );
    assert.equal(reopen.status, 200);

    const cancel = await api<{ cancelled: boolean }>(
      app,
      host,
      `/api/listings/${created.data.id}/cancel`,
      {},
    );
    assert.equal(cancel.status, 200);
    const hiddenFromBrowse = await fetch(`${app.url}/api/listings`);
    const hiddenData = await hiddenFromBrowse.json() as {
      listings: Array<{ id: string }>;
    };
    assert.ok(!hiddenData.listings.some((listing) => listing.id === created.data.id));
    assert.ok(hiddenData.listings.some((listing) => listing.id === usTable.data.id));

    const direct = await fetch(`${app.url}/api/listings/${created.data.id}`);
    assert.equal(direct.status, 200);
    const directData = await direct.json() as { listing: Record<string, unknown> };
    assert.equal(directData.listing.status, "cancelled");
    assert.equal(directData.listing.service_status, "cancelled");
  } finally {
    await cleanup([host, guest]);
  }
});

test("API preserves counteroffer expiry, releases capacity, and creates confirmation events", async () => {
  const host = await createUser();
  const guest = await createUser();
  const otherGuest = await createUser();
  const app = await startApi([host, guest, otherGuest]);
  try {
    const listingId = await publishSeat(app, host, 3);
    const request = await api<{ id: string }>(app, guest, `/api/listings/${listingId}/bookings`, {
      quantity: 3,
      groupAdults: 2,
      groupChildren: 1,
      note: "We will arrive together.",
    });
    assert.equal(request.status, 201);
    const original = await pool.query<{ expires_at: Date; cutoff_at: Date }>(
      "select expires_at, cutoff_at from bookings where id = $1",
      [request.data.id],
    );
    const expiry = original.rows[0]?.expires_at.toISOString();
    const originalRow = original.rows[0];
    assert.ok(originalRow);
    assert.ok(originalRow.expires_at.getTime() - Date.now() > 119 * 60_000);
    assert.ok(originalRow.expires_at.getTime() - Date.now() < 121 * 60_000);
    assert.ok(originalRow.expires_at < originalRow.cutoff_at);
    const counter = await api<{ status: string; heldQuantity: number }>(
      app,
      host,
      `/api/bookings/${request.data.id}/counteroffer`,
      { quantity: 1 },
    );
    assert.equal(counter.status, 200);
    assert.equal(counter.data.status, "counteroffered");
    assert.equal(counter.data.heldQuantity, 1);
    const afterCounter = await pool.query<{ expires_at: Date; status: string; held_quantity: number }>(
      "select expires_at, status, held_quantity from bookings where id = $1",
      [request.data.id],
    );
    assert.equal(afterCounter.rows[0]?.expires_at.toISOString(), expiry);
    assert.equal(afterCounter.rows[0]?.held_quantity, 1);
    assert.equal(afterCounter.rows[0]?.status, "counteroffered");

    const listings = await api<{ listings: Array<{ id: string; available_quantity: number }> }>(
      app,
      guest,
      "/api/listings",
    );
    assert.equal(listings.data.listings.find((listing) => listing.id === listingId)?.available_quantity, 2);
    const anotherRequest = await api<{ id: string }>(
      app,
      otherGuest,
      `/api/listings/${listingId}/bookings`,
      { quantity: 2, groupAdults: 2, groupChildren: 0, note: "" },
    );
    assert.equal(anotherRequest.status, 201);

    const accepted = await api<{ status: string; heldQuantity: number }>(
      app,
      guest,
      `/api/bookings/${request.data.id}/accept-counteroffer`,
      {},
    );
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.status, "confirmed");
    const event = await pool.query<{ count: number }>(
      "select count(*)::int as count from booking_events where booking_id = $1 and event_type = 'booking_confirmed'",
      [request.data.id],
    );
    assert.equal(event.rows[0]?.count, 1);

    const secondCounter = await api<{ id: string }>(
      app,
      host,
      `/api/bookings/${anotherRequest.data.id}/counteroffer`,
      { quantity: 1 },
    );
    assert.equal(secondCounter.status, 200);
    const secondDecline = await api<{ status: string }>(
      app,
      otherGuest,
      `/api/bookings/${anotherRequest.data.id}/decline-counteroffer`,
      {},
    );
    assert.equal(secondDecline.data.status, "declined");

    const hostInbox = await api<{ bookings: Array<Record<string, unknown>> }>(app, host, "/api/bookings/host-inbox");
    const visibleRequest = hostInbox.data.bookings.find((booking) => booking.id === request.data.id);
    assert.ok(visibleRequest);
    assert.equal(visibleRequest.requester_public_code !== undefined, true);
    assert.equal(visibleRequest.requester_gender, "woman");
    assert.equal(visibleRequest.requester_profile_status, "student");
    assert.equal(visibleRequest.group_adults, 2);
    assert.equal(visibleRequest.group_children, 1);
    assert.equal("requester_email" in visibleRequest, false);
    assert.equal("requester_name" in visibleRequest, false);

    const longHoldListing = await publishSeat(app, host, 2, 240);
    const longHold = await api<{ id: string }>(
      app,
      otherGuest,
      `/api/listings/${longHoldListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    const holdTimes = await pool.query<{ requested_at: Date; expires_at: Date; cutoff_at: Date }>(
      "select requested_at, expires_at, cutoff_at from bookings where id = $1",
      [longHold.data.id],
    );
    const held = holdTimes.rows[0];
    assert.ok(held);
    assert.ok(held.expires_at.getTime() - held.requested_at.getTime() > 119 * 60_000);
    assert.ok(held.expires_at.getTime() - held.requested_at.getTime() < 121 * 60_000);
    assert.ok(held.expires_at < held.cutoff_at);
  } finally {
    await cleanup([host, guest, otherGuest]);
  }
});

test("API expires holds, releases capacity after decline, and records late cancellation actor", async () => {
  const host = await createUser();
  const guest = await createUser();
  const nextGuest = await createUser();
  const replacementGuest = await createUser();
  const app = await startApi(
    [host, guest, nextGuest, replacementGuest],
    async () => new Date(Date.now() + 15 * 60_000).toISOString().slice(11, 16),
  );
  try {
    const expiringListing = await publishSeat(app, host, 1);
    const expiringRequest = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${expiringListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(expiringRequest.status, 201);
    await pool.query("update bookings set expires_at = now() - interval '1 second' where id = $1", [expiringRequest.data.id]);
    const replacement = await api<{ id: string }>(
      app,
      nextGuest,
      `/api/listings/${expiringListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    assert.equal(replacement.status, 201);
    const expiredRow = await pool.query<{ status: string; held_quantity: number }>(
      "select status, held_quantity from bookings where id = $1",
      [expiringRequest.data.id],
    );
    assert.equal(expiredRow.rows[0]?.status, "expired");
    assert.equal(expiredRow.rows[0]?.held_quantity, 0);

    const declinedListing = await publishSeat(app, host, 1);
    const declinedRequest = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${declinedListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    const declined = await api<{ status: string }>(
      app,
      host,
      `/api/bookings/${declinedRequest.data.id}/decline`,
      {},
    );
    assert.equal(declined.data.status, "declined");
    assert.equal((await api<{ id: string }>(
      app,
      nextGuest,
      `/api/listings/${declinedListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    )).status, 201);

    const withdrawnListing = await publishSeat(app, host, 1);
    const withdrawnRequest = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${withdrawnListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    const withdrawn = await api<{ status: string }>(
      app,
      guest,
      `/api/bookings/${withdrawnRequest.data.id}/withdraw`,
      {},
    );
    assert.equal(withdrawn.data.status, "withdrawn");
    assert.equal((await api<{ id: string }>(
      app,
      nextGuest,
      `/api/listings/${withdrawnListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    )).status, 201);

    const cancelListingId = await publishSeat(app, host, 1, 15);
    const confirmedRequest = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${cancelListingId}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    const confirmed = await api<{ status: string }>(
      app,
      host,
      `/api/bookings/${confirmedRequest.data.id}/accept`,
      {},
    );
    assert.equal(confirmed.data.status, "confirmed");
    const cancelled = await api<{ status: string; lateCancelled: boolean }>(
      app,
      guest,
      `/api/bookings/${confirmedRequest.data.id}/cancel`,
      {},
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, "cancelled");
    assert.equal(cancelled.data.lateCancelled, true);
    const row = await pool.query<{ cancelled_by_account_id: string; late_cancelled: boolean }>(
      "select cancelled_by_account_id, late_cancelled from bookings where id = $1",
      [confirmedRequest.data.id],
    );
    assert.equal(row.rows[0]?.cancelled_by_account_id, guest.accountId);
    assert.equal(row.rows[0]?.late_cancelled, true);
    assert.equal((await api<{ id: string }>(
      app,
      replacementGuest,
      `/api/listings/${cancelListingId}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    )).status, 201);

    const closedListing = await publishSeat(app, host, 1, 20);
    const closedRequest = await api<{ id: string }>(
      app,
      guest,
      `/api/listings/${closedListing}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    await api<{ status: string }>(app, host, `/api/bookings/${closedRequest.data.id}/accept`, {});
    await pool.query(
      "update bookings set rating_eligible_at = now() - interval '1 second' where id = $1",
      [closedRequest.data.id],
    );
    const lateAttempt = await api<{ code: string }>(
      app,
      guest,
      `/api/bookings/${closedRequest.data.id}/cancel`,
      {},
    );
    assert.equal(lateAttempt.status, 409);
    assert.equal(lateAttempt.data.code, "rating_eligible");
  } finally {
    await cleanup([host, guest, nextGuest, replacementGuest]);
  }
});

test("API rechecks the booking cutoff after waiting for the listing lock", async () => {
  const host = await createUser();
  const guest = await createUser();
  const app = await startApi([host, guest]);
  const listingId = await publishSeat(app, host, 1);
  const lockClient = await pool.connect();
  try {
    const second = await pool.query<{ time: string; date: string }>(
      `select to_char((now() + interval '2 seconds') at time zone 'UTC', 'HH24:MI:SS') as time,
              to_char((now() + interval '2 seconds') at time zone 'UTC', 'YYYY-MM-DD') as date`,
    );
    await pool.query(
      `update listing_registry set event_date = $2 where id = $1`,
      [listingId, second.rows[0]?.date],
    );
    await pool.query(
      "update seat_offers set start_time = $2, end_time = ($2::time + interval '1 hour')::time where listing_id = $1",
      [listingId, second.rows[0]?.time],
    );
    await lockClient.query("begin");
    await lockClient.query("select id from listing_registry where id = $1 for update", [listingId]);
    const attempt = api<{ code: string }>(
      app,
      guest,
      `/api/listings/${listingId}/bookings`,
      { quantity: 1, groupAdults: 1, groupChildren: 0, note: "" },
    );
    await new Promise((resolve) => setTimeout(resolve, 2400));
    await lockClient.query("commit");
    const response = await attempt;
    assert.equal(response.status, 409);
    assert.equal(response.data.code, "booking_cutoff");
  } finally {
    await lockClient.query("rollback").catch(() => undefined);
    lockClient.release();
    await cleanup([host, guest]);
  }
});
