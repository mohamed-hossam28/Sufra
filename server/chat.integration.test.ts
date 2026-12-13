import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { Pool } from "pg";
import { after, test } from "node:test";
import type { ClerkIdentity } from "./account-routes";
import { ensureAccountForIdentity } from "./account-service";
import { createChatsRouter, createNotificationsRouter } from "./chat-routes";
import { processTimedEvents } from "./chat-service";
import { pool } from "./db";
import { createBookingsRouter, createListingsRouter } from "./marketplace-routes";

interface TestUser {
  clerkUserId: string;
  accountId: string;
  publicCode: string;
  identity: ClerkIdentity;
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
  assert.ok(sessionSecret, "SESSION_SECRET is required for PostgreSQL chat tests.");
  const clerkUserId = `chat-test-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const account = await ensureAccountForIdentity(
    pool,
    { clerkUserId, verifiedEmail: email },
    sessionSecret,
  );
  const updated = await pool.query<{ public_code: string }>(
    `update accounts
     set gender = 'woman', profile_status = 'student', adult_confirmed_at = now()
     where id = $1
     returning public_code`,
    [account.id],
  );
  return {
    clerkUserId,
    accountId: account.id,
    publicCode: updated.rows[0]!.public_code,
    identity: { clerkUserId, primaryEmail: email, emailVerified: true },
  };
}

async function startApi(users: TestUser[]) {
  const byId = new Map(users.map((u) => [u.clerkUserId, u.identity]));
  const app = express();
  app.use(express.json());
  const dependencies = {
    pool,
    sessionSecret: process.env.SESSION_SECRET,
    getUserId: (request: express.Request) => request.header("x-test-user") ?? null,
    getIdentity: async (userId: string) => {
      const identity = byId.get(userId);
      if (!identity) throw new Error(`Unknown test user ${userId}`);
      return identity;
    },
    resolveSeatSunsetTime: async () => "23:58",
  };
  app.use("/api/listings", createListingsRouter(dependencies));
  app.use("/api/bookings", createBookingsRouter(dependencies));
  app.use("/api/chats", createChatsRouter(dependencies));
  app.use("/api/notifications", createNotificationsRouter(dependencies));

  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { url: `http://127.0.0.1:${address.port}`, server };
}

async function apiJson<T>(
  baseUrl: string,
  path: string,
  user: TestUser,
  init?: RequestInit,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-test-user": user.clerkUserId,
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as T;
  return { status: response.status, body };
}

function futureDate(daysAhead = 5): string {
  const date = new Date(Date.now() + daysAhead * 86_400_000);
  return date.toISOString().slice(0, 10);
}

test("booking confirmation opens one private chat, supports idempotent messages, private read positions, nonparticipant 403, and host-only versioned location sharing", async () => {
  const host = await createUser();
  const guest = await createUser();
  const outsider = await createUser();
  const api = await startApi([host, guest, outsider]);

  // 1. Host publishes a seat offer & guest requests
  const published = await apiJson<{ id: string }>(api.url, "/api/listings/seats", host, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: "cairo-maadi",
      areaName: "Maadi",
      city: "Cairo",
      countryCode: "EG",
      eventDate: futureDate(6),
      timeZone: "Africa/Cairo",
      capacity: 4,
      audience: "everyone",
      householdDetails: "Family home",
      description: "Warm iftar table",
    }),
  });
  assert.equal(published.status, 201);

  const requested = await apiJson<{ id: string }>(
    api.url,
    `/api/listings/${published.body.id}/bookings`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 2, groupAdults: 2, groupChildren: 0, note: "Salam!" }),
    },
  );
  assert.equal(requested.status, 201);
  const bookingId = requested.body.id;

  // Host receives generic request notification
  const hostNotifs1 = await apiJson<{
    notifications: Array<{ eventType: string; bookingId: string | null }>;
    unreadRequestsCount: number;
  }>(api.url, "/api/notifications", host);
  assert.equal(hostNotifs1.status, 200);
  assert.equal(hostNotifs1.body.unreadRequestsCount, 1);
  assert.equal(hostNotifs1.body.notifications[0]?.eventType, "booking_requested");

  // 2. Host accepts -> creates exactly one reservation chat & guest approval notification
  const accepted = await apiJson<{ id: string; status: string }>(
    api.url,
    `/api/bookings/${bookingId}/accept`,
    host,
    { method: "POST", body: JSON.stringify({}) },
  );
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.status, "confirmed");

  const guestChats = await apiJson<{ chats: Array<{ id: string; bookingId: string; counterpartPublicCode: string }> }>(
    api.url,
    "/api/chats",
    guest,
  );
  assert.equal(guestChats.status, 200);
  assert.equal(guestChats.body.chats.length, 1);
  const chatId = guestChats.body.chats[0]!.id;
  assert.equal(guestChats.body.chats[0]!.bookingId, bookingId);
  assert.equal(guestChats.body.chats[0]!.counterpartPublicCode, host.publicCode);

  const guestNotifs = await apiJson<{
    notifications: Array<{ eventType: string; chatId: string | null }>;
    unreadRequestsCount: number;
  }>(api.url, "/api/notifications", guest);
  assert.equal(guestNotifs.body.unreadRequestsCount, 1);
  assert.equal(guestNotifs.body.notifications[0]?.eventType, "booking_approved");
  assert.equal(guestNotifs.body.notifications[0]?.chatId, chatId);

  // 3. Nonparticipant cannot access chat
  const outsiderGet = await apiJson<{ code: string }>(api.url, `/api/chats/${chatId}`, outsider);
  assert.equal(outsiderGet.status, 403);
  assert.equal(outsiderGet.body.code, "not_chat_participant");

  const outsiderSend = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    outsider,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: randomUUID(), body: "Sneaky" }),
    },
  );
  assert.equal(outsiderSend.status, 403);

  // 4. Idempotent message send + generic alert (no message text in alert!)
  const sendKey = randomUUID();
  const secretMsgText = "Secret door code 9942";
  const msg1 = await apiJson<{ message: { id: string; body: string }; deduplicated: boolean }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    host,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: sendKey, body: secretMsgText }),
    },
  );
  assert.equal(msg1.status, 201);
  assert.equal(msg1.body.deduplicated, false);

  const msg1Retry = await apiJson<{ message: { id: string }; deduplicated: boolean }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    host,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: sendKey, body: secretMsgText }),
    },
  );
  assert.equal(msg1Retry.status, 200);
  assert.equal(msg1Retry.body.deduplicated, true);
  assert.equal(msg1Retry.body.message.id, msg1.body.message.id);

  const msg2 = await apiJson<{ message: { id: string } }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    host,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: randomUUID(), body: "Second message" }),
    },
  );
  assert.equal(msg2.status, 201);

  // Guest sees 2 unread messages, and notifications never contain the message body!
  const guestNotifsAfterMsg = await apiJson<{
    notifications: Array<Record<string, unknown>>;
    unreadMessagesCount: number;
  }>(api.url, "/api/notifications", guest);
  assert.equal(guestNotifsAfterMsg.body.unreadMessagesCount, 2);
  assert.equal(JSON.stringify(guestNotifsAfterMsg.body.notifications).includes(secretMsgText), false);

  // Guest marks read ONLY up to msg1 -> msg2 remains unread!
  const mark1 = await apiJson<{ ok: boolean }>(api.url, `/api/chats/${chatId}/read`, guest, {
    method: "POST",
    body: JSON.stringify({ lastReadMessageId: msg1.body.message.id }),
  });
  assert.equal(mark1.status, 200);

  const guestNotifsAfterMark1 = await apiJson<{ unreadMessagesCount: number }>(
    api.url,
    "/api/notifications",
    guest,
  );
  assert.equal(guestNotifsAfterMark1.body.unreadMessagesCount, 1);

  // Guest marks read through msg2 -> 0 unread across sessions
  await apiJson(api.url, `/api/chats/${chatId}/read`, guest, {
    method: "POST",
    body: JSON.stringify({ lastReadMessageId: msg2.body.message.id }),
  });
  const guestNotifsAfterMark2 = await apiJson<{ unreadMessagesCount: number }>(
    api.url,
    "/api/notifications",
    guest,
  );
  assert.equal(guestNotifsAfterMark2.body.unreadMessagesCount, 0);

  // 5. Location sharing: guest blocked, unconfirmed blocked, host share & correction preserve versions
  const guestShare = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/location`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({
        label: "Guest attempt",
        latitude: 30.04,
        longitude: 31.23,
        confirmed: true,
      }),
    },
  );
  assert.equal(guestShare.status, 403);
  assert.equal(guestShare.body.code, "host_only_location_share");

  const unconfirmedShare = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/location`,
    host,
    {
      method: "POST",
      body: JSON.stringify({
        label: "14 Al-Nasr St",
        latitude: 29.96,
        longitude: 31.25,
        confirmed: false,
      }),
    },
  );
  assert.equal(unconfirmedShare.status, 400);
  assert.equal(unconfirmedShare.body.code, "confirmation_required");

  const shareV1 = await apiJson<{
    locationCard: { state: string; versionNumber: number; label: string; arrivalTime: string };
  }>(api.url, `/api/chats/${chatId}/location`, host, {
    method: "POST",
    body: JSON.stringify({
      label: "14 Al-Nasr St, Maadi",
      latitude: 29.9602,
      longitude: 31.2569,
      note: "Ring bell 4",
      confirmed: true,
    }),
  });
  assert.equal(shareV1.status, 201);
  assert.equal(shareV1.body.locationCard.state, "shared");
  assert.equal(shareV1.body.locationCard.versionNumber, 1);
  assert.equal(shareV1.body.locationCard.arrivalTime, "23:58"); // defaulted to iftar start_time

  const shareV2 = await apiJson<{
    locationCard: { state: string; versionNumber: number; label: string; arrivalTime: string };
  }>(api.url, `/api/chats/${chatId}/location`, host, {
    method: "POST",
    body: JSON.stringify({
      label: "16 Al-Nasr St, Gate B",
      latitude: 29.961,
      longitude: 31.257,
      arrivalTime: "18:30",
      note: "Corrected entrance",
      confirmed: true,
    }),
  });
  assert.equal(shareV2.status, 201);
  assert.equal(shareV2.body.locationCard.versionNumber, 2);

  // Verify both versions exist in DB (ADR-0003) and notification omits exact location!
  const versionsInDb = await pool.query<{ version_number: number }>(
    `select version_number from chat_location_versions where chat_id = $1 order by version_number`,
    [chatId],
  );
  assert.deepEqual(
    versionsInDb.rows.map((r) => r.version_number),
    [1, 2],
  );
  const guestNotifsAfterLoc = await apiJson<{ notifications: Array<{ eventType: string }> }>(
    api.url,
    "/api/notifications",
    guest,
  );
  assert.equal(
    JSON.stringify(guestNotifsAfterLoc.body.notifications).includes("16 Al-Nasr St"),
    false,
  );
  assert.ok(guestNotifsAfterLoc.body.notifications.some((n) => n.eventType === "location_shared"));
  assert.ok(guestNotifsAfterLoc.body.notifications.some((n) => n.eventType === "location_corrected"));

  // 6. Cancellation freezes chat and redacts location in API response
  const cancelled = await apiJson<{ status: string }>(
    api.url,
    `/api/bookings/${bookingId}/cancel`,
    guest,
    { method: "POST", body: JSON.stringify({}) },
  );
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, "cancelled");

  const detailAfterCancel = await apiJson<{
    chat: { canSend: boolean; readOnlyReason: string };
    locationCard: Record<string, unknown>;
    messages: Array<{ body: string }>;
  }>(api.url, `/api/chats/${chatId}`, guest);
  assert.equal(detailAfterCancel.status, 200);
  assert.equal(detailAfterCancel.body.chat.canSend, false);
  assert.equal(detailAfterCancel.body.chat.readOnlyReason, "booking_cancelled");
  assert.equal(detailAfterCancel.body.messages.length, 2); // still readable!
  assert.equal(detailAfterCancel.body.locationCard.state, "redacted");
  assert.equal(detailAfterCancel.body.locationCard.canCopyAndOpenMaps, false);
  assert.equal("label" in detailAfterCancel.body.locationCard, false);
  assert.equal("latitude" in detailAfterCancel.body.locationCard, false);
  assert.equal("arrivalTime" in detailAfterCancel.body.locationCard, false);

  const sendAfterCancel = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    host,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: randomUUID(), body: "Blocked" }),
    },
  );
  assert.equal(sendAfterCancel.status, 409);
  assert.equal(sendAfterCancel.body.code, "chat_read_only");
});

test("meal pickup window validation, stopped-account read-only redaction, completed booking usability, and idempotent timed event sweeps", async () => {
  const giver = await createUser();
  const guest = await createUser();
  const api = await startApi([giver, guest]);

  const mealListing = await apiJson<{ id: string }>(api.url, "/api/listings/meals", giver, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: "cairo-zamalek",
      areaName: "Zamalek",
      city: "Cairo",
      countryCode: "EG",
      eventDate: futureDate(7),
      timeZone: "Africa/Cairo",
      capacity: 3,
      pickupTime: "18:00",
      foodDetails: "3 warm rice and chicken trays",
      dietaryDetails: "Halal",
      allergens: "None",
    }),
  });
  assert.equal(mealListing.status, 201);

  const req = await apiJson<{ id: string }>(
    api.url,
    `/api/listings/${mealListing.body.id}/bookings`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 2, groupAdults: 1, groupChildren: 0, note: "Pickup" }),
    },
  );
  assert.equal(req.status, 201);
  const bookingId = req.body.id;

  // Counteroffer -> guest accepts counteroffer -> opens chat
  await apiJson(api.url, `/api/bookings/${bookingId}/counteroffer`, giver, {
    method: "POST",
    body: JSON.stringify({ quantity: 1 }),
  });
  const acceptedCounter = await apiJson<{ status: string }>(
    api.url,
    `/api/bookings/${bookingId}/accept-counteroffer`,
    guest,
    { method: "POST", body: JSON.stringify({}) },
  );
  assert.equal(acceptedCounter.status, 200);
  assert.equal(acceptedCounter.body.status, "confirmed");

  const chatsRes = await apiJson<{ chats: Array<{ id: string }> }>(api.url, "/api/chats", giver);
  const chatId = chatsRes.body.chats[0]!.id;

  // Meal pickup arrival outside 18:00-19:00 is rejected
  const badTime = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/location`,
    giver,
    {
      method: "POST",
      body: JSON.stringify({
        label: "Zamalek Club Gate 2",
        latitude: 30.06,
        longitude: 31.22,
        arrivalTime: "20:15",
        confirmed: true,
      }),
    },
  );
  assert.equal(badTime.status, 400);
  assert.equal(badTime.body.code, "arrival_outside_pickup_window");

  // Meal pickup arrival inside 18:00-19:00 succeeds
  const goodTime = await apiJson<{ locationCard: { state: string; arrivalTime: string } }>(
    api.url,
    `/api/chats/${chatId}/location`,
    giver,
    {
      method: "POST",
      body: JSON.stringify({
        label: "Zamalek Club Gate 2",
        latitude: 30.06,
        longitude: 31.22,
        arrivalTime: "18:30",
        confirmed: true,
      }),
    },
  );
  assert.equal(goodTime.status, 201);
  assert.equal(goodTime.body.locationCard.arrivalTime, "18:30");

  // Normally completed booking (rating_eligible_at in the past) remains usable while both accounts are active!
  await pool.query(
    `update bookings
     set start_at = now() - interval '3 hours',
         rating_eligible_at = now() - interval '1 hour'
     where id = $1`,
    [bookingId],
  );
  const postEventSend = await apiJson<{ message: { id: string } }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: randomUUID(), body: "Thank you for the meal!" }),
    },
  );
  assert.equal(postEventSend.status, 201);

  // Timed event sweep creates rating_available once per participant, never duplicates on repeat runs
  const sweep1 = await processTimedEvents(pool);
  assert.ok(sweep1.ratingNotificationsInserted >= 2);
  const sweep2 = await processTimedEvents(pool);
  assert.equal(sweep2.ratingNotificationsInserted, 0);
  const restartedWorkerPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });
  try {
    const restartedSweep = await processTimedEvents(restartedWorkerPool);
    assert.equal(restartedSweep.ratingNotificationsInserted, 0);
  } finally {
    await restartedWorkerPool.end();
  }

  const ratingRows = await pool.query<{ count: number }>(
    `select count(*)::int as count from notifications where event_key = $1`,
    [`rating_available:${bookingId}`],
  );
  assert.equal(ratingRows.rows[0]?.count, 2);

  // Pausing an account freezes chat and redacts location while keeping history readable
  await pool.query(`update accounts set account_status = 'stopped' where id = $1`, [guest.accountId]);
  const stoppedView = await apiJson<{
    chat: { canSend: boolean; readOnlyReason: string };
    locationCard: Record<string, unknown>;
    messages: Array<{ body: string }>;
  }>(api.url, `/api/chats/${chatId}`, guest);
  assert.equal(stoppedView.status, 200);
  assert.equal(stoppedView.body.chat.canSend, false);
  assert.equal(stoppedView.body.chat.readOnlyReason, "account_stopped");
  assert.equal(stoppedView.body.locationCard.state, "redacted");
  assert.equal("latitude" in stoppedView.body.locationCard, false);
  assert.equal(stoppedView.body.messages.length, 1);

  const stoppedSend = await apiJson<{ code: string }>(
    api.url,
    `/api/chats/${chatId}/messages`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ clientSendId: randomUUID(), body: "Blocked while stopped" }),
    },
  );
  assert.equal(stoppedSend.status, 403);
  assert.equal(stoppedSend.body.code, "account_stopped");
});
