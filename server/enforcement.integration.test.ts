import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { after, test } from "node:test";
import type { ClerkIdentity } from "./account-routes";
import { ensureAccountForIdentity } from "./account-service";
import { createChatsRouter, createNotificationsRouter } from "./chat-routes";
import { processTimedEvents } from "./chat-service";
import { pool } from "./db";
import {
  createRatingsRouter,
  createReportsRouter,
  createReviewRouter,
} from "./enforcement-routes";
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

async function createUser(role: "participant" | "reviewer" | "admin" = "participant"): Promise<TestUser> {
  const sessionSecret = process.env.SESSION_SECRET;
  assert.ok(sessionSecret, "SESSION_SECRET is required for PostgreSQL enforcement tests.");
  const clerkUserId = `enf-test-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const account = await ensureAccountForIdentity(
    pool,
    { clerkUserId, verifiedEmail: email },
    sessionSecret,
  );
  const updated = await pool.query<{ public_code: string }>(
    `update accounts
     set adult_confirmed_at = now(), gender = 'woman', profile_status = 'worker', role = $2
     where id = $1
     returning public_code`,
    [account.id, role],
  );
  return {
    clerkUserId,
    accountId: account.id,
    publicCode: updated.rows[0]!.public_code,
    identity: { clerkUserId, primaryEmail: email, emailVerified: true },
  };
}

async function createTestApi(users: TestUser[]) {
  const byId = new Map(users.map((u) => [u.clerkUserId, u.identity]));
  const app = express();
  app.use(express.json());
  const deps = {
    pool,
    sessionSecret: process.env.SESSION_SECRET,
    getUserId: (request: express.Request) => request.header("x-test-user") ?? null,
    getIdentity: async (clerkUserId: string) => {
      const identity = byId.get(clerkUserId);
      if (!identity) throw new Error(`Unknown test user ${clerkUserId}`);
      return identity;
    },
    resolveSeatSunsetTime: async () => "18:05",
  };
  app.use("/api/listings", createListingsRouter(deps));
  app.use("/api/bookings", createBookingsRouter(deps));
  app.use("/api/chats", createChatsRouter(deps));
  app.use("/api/notifications", createNotificationsRouter(deps));
  app.use("/api/ratings", createRatingsRouter(deps));
  app.use("/api/reports", createReportsRouter(deps));
  app.use("/api/review", createReviewRouter(deps));

  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    url: `http://127.0.0.1:${address.port}`,
    registerUser(user: TestUser) {
      byId.set(user.clerkUserId, user.identity);
    },
  };
}

async function apiJson<T>(
  baseUrl: string,
  path: string,
  user: TestUser | null,
  init: RequestInit = {},
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(user ? { "x-test-user": user.clerkUserId } : {}),
      ...init.headers,
    },
  });
  return { status: response.status, body: (await response.json()) as T };
}

async function createConfirmedSeatBooking(
  baseUrl: string,
  host: TestUser,
  guest: TestUser,
  eventDate: string,
  capacity = 2,
): Promise<{ listingId: string; bookingId: string; chatId: string }> {
  const created = await apiJson<{ id: string }>(baseUrl, "/api/listings/seats", host, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: `osm:enf-${randomUUID().slice(0, 8)}`,
      areaName: "Maadi",
      city: "Cairo",
      countryCode: "EG",
      eventDate,
      timeZone: "Africa/Cairo",
      capacity,
      audience: "everyone",
      householdDetails: "Family iftar",
      description: "Warm iftar seats.",
    }),
  });
  assert.equal(created.status, 201);
  const listingId = created.body.id;

  const requested = await apiJson<{ id: string }>(
    baseUrl,
    `/api/listings/${listingId}/bookings`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 1, groupAdults: 1, groupChildren: 0, note: "Joining" }),
    },
  );
  assert.equal(requested.status, 201);
  const bookingId = requested.body.id;

  const accepted = await apiJson<{ status: string }>(
    baseUrl,
    `/api/bookings/${bookingId}/accept`,
    host,
    { method: "POST" },
  );
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.status, "confirmed");

  const chatRes = await pool.query<{ id: string }>(
    `select id from reservation_chats where booking_id = $1`,
    [bookingId],
  );
  return { listingId, bookingId, chatId: chatRes.rows[0]!.id };
}

test("exact-boundary ratings (0 reviews, 3.5 active, <3.5 auto-stop), retry idempotency, and post-reactivation fresh check", async () => {
  const host = await createUser();
  const guest1 = await createUser();
  const guest2 = await createUser();
  const guest3 = await createUser();
  const guest4 = await createUser();
  const reviewer = await createUser("reviewer");
  const api = await createTestApi([host, guest1, guest2, guest3, guest4, reviewer]);

  // Create 4 confirmed bookings for host
  const b1 = await createConfirmedSeatBooking(api.url, host, guest1, "2027-04-10");
  const b2 = await createConfirmedSeatBooking(api.url, host, guest2, "2027-04-11");
  const b3 = await createConfirmedSeatBooking(api.url, host, guest3, "2027-04-12");
  const b4 = await createConfirmedSeatBooking(api.url, host, guest4, "2027-04-13");

  // Rating before qualification is rejected
  const tooEarly = await apiJson<{ code: string }>(
    api.url,
    `/api/ratings/${b1.bookingId}`,
    guest1,
    { method: "POST", body: JSON.stringify({ score: 5 }) },
  );
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.body.code, "rating_not_open_yet");

  // Make bookings 1, 2, 3 qualify
  await pool.query(
    `update bookings
     set start_at = now() - interval '2 hours',
         rating_eligible_at = now() - interval '1 hour'
     where id = any($1::uuid[])`,
    [[b1.bookingId, b2.bookingId, b3.bookingId]],
  );

  // Zero ratings at 3rd qualification -> host MUST stay active, score is null
  await processTimedEvents(pool);
  const hostAfter3Zero = await pool.query<{ account_status: string }>(
    `select account_status from accounts where id = $1`,
    [host.accountId],
  );
  assert.equal(hostAfter3Zero.rows[0]?.account_status, "active");

  // Submit 3 and 4 -> exact average = 3.5 -> MUST stay active!
  const r1 = await apiJson<{ rating: { score: number }; deduplicated: boolean; autoStopped: boolean }>(
    api.url,
    `/api/ratings/${b1.bookingId}`,
    guest1,
    { method: "POST", body: JSON.stringify({ score: 3 }) },
  );
  assert.equal(r1.status, 201);
  assert.equal(r1.body.deduplicated, false);
  // Wait: after 1 rating of 3 on 3 qualifying bookings, avg is 3.0 < 3.5 -> auto-stops!
  // Let's verify that exact case first, then reactivate and test exact 3.5!
  assert.equal(r1.body.autoStopped, true);

  // Retry of r1 returns 200 deduplicated without duplicating audit logs
  const r1Retry = await apiJson<{ deduplicated: boolean; autoStopped: boolean }>(
    api.url,
    `/api/ratings/${b1.bookingId}`,
    guest1,
    { method: "POST", body: JSON.stringify({ score: 3 }) },
  );
  assert.equal(r1Retry.status, 200);
  assert.equal(r1Retry.body.deduplicated, true);
  assert.equal(r1Retry.body.autoStopped, false);

  // Check auto-stop audit log has qualification & score evidence
  const auditLogs = await apiJson<{
    logs: Array<{
      actorType: string;
      action: string;
      targetId: string;
      evidence: { qualifyingReservationCount?: number; ratingCount?: number; exactAverage?: number };
    }>;
  }>(api.url, "/api/review/audit-logs", reviewer);
  assert.equal(auditLogs.status, 200);
  const autoStopLog = auditLogs.body.logs.find(
    (l) => l.action === "account_stopped_auto" && l.targetId === host.accountId,
  );
  assert.ok(autoStopLog);
  assert.equal(autoStopLog.actorType, "system");
  assert.equal(autoStopLog.evidence.qualifyingReservationCount, 3);
  assert.equal(autoStopLog.evidence.ratingCount, 1);
  assert.equal(autoStopLog.evidence.exactAverage, 3);

  // Reactivate host via reviewer
  const reactivated = await apiJson<{ accountStatus: string }>(
    api.url,
    `/api/review/accounts/${host.accountId}/reactivate`,
    reviewer,
    { method: "POST", body: JSON.stringify({ reason: "Reviewed and cleared." }) },
  );
  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.accountStatus, "active");

  // Worker sweep after manual reactivation MUST NOT re-stop on the old score!
  const postReactSweep = await processTimedEvents(pool);
  assert.equal(postReactSweep.accountsAutoStopped, 0);
  const hostStillActive = await pool.query<{ account_status: string }>(
    `select account_status from accounts where id = $1`,
    [host.accountId],
  );
  assert.equal(hostStillActive.rows[0]?.account_status, "active");

  // Guest 2 submits 4 -> average is now (3 + 4) / 2 = EXACTLY 3.5 -> MUST stay active!
  const r2 = await apiJson<{ deduplicated: boolean; autoStopped: boolean }>(
    api.url,
    `/api/ratings/${b2.bookingId}`,
    guest2,
    { method: "POST", body: JSON.stringify({ score: 4 }) },
  );
  assert.equal(r2.status, 201);
  assert.equal(r2.body.autoStopped, false);

  // Guest 3 submits 3 -> average is (3 + 4 + 3) / 3 = 3.3333 < 3.5 -> fresh check auto-stops!
  const r3 = await apiJson<{ deduplicated: boolean; autoStopped: boolean }>(
    api.url,
    `/api/ratings/${b3.bookingId}`,
    guest3,
    { method: "POST", body: JSON.stringify({ score: 3 }) },
  );
  assert.equal(r3.status, 201);
  assert.equal(r3.body.autoStopped, true);

  // Verify unqualified booking b4 was canceled by the stop cascade, while qualified b1-b3 stayed confirmed!
  const bookingStates = await pool.query<{ id: string; status: string }>(
    `select id, status from bookings where id = any($1::uuid[])`,
    [[b1.bookingId, b2.bookingId, b3.bookingId, b4.bookingId]],
  );
  const byBookingId = new Map(bookingStates.rows.map((r) => [r.id, r.status]));
  assert.equal(byBookingId.get(b1.bookingId), "confirmed");
  assert.equal(byBookingId.get(b2.bookingId), "confirmed");
  assert.equal(byBookingId.get(b3.bookingId), "confirmed");
  assert.equal(byBookingId.get(b4.bookingId), "cancelled");
});

test("stop cascade, reviewer hide vs stop hide, reactivation restore, versioned location-card snapshot, and admin/reviewer RBAC", async () => {
  const host = await createUser();
  const otherHost = await createUser();
  const guest = await createUser();
  const outsider = await createUser();
  const reviewer = await createUser("reviewer");
  const admin = await createUser("admin");
  const api = await createTestApi([host, otherHost, guest, outsider, reviewer, admin]);

  // Host publishes two future listings: one will be reviewer-hidden, one stays published until stop
  const reviewerHiddenRes = await apiJson<{ id: string }>(api.url, "/api/listings/seats", host, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: `osm:rev-${randomUUID().slice(0, 8)}`,
      areaName: "Zamalek",
      city: "Cairo",
      countryCode: "EG",
      eventDate: "2027-05-01",
      timeZone: "Africa/Cairo",
      capacity: 3,
      audience: "everyone",
      householdDetails: "Family",
      description: "Listing to be reviewer-hidden.",
    }),
  });
  const reviewerHiddenListingId = reviewerHiddenRes.body.id;

  const stopHiddenRes = await apiJson<{ id: string }>(api.url, "/api/listings/seats", host, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: `osm:stp-${randomUUID().slice(0, 8)}`,
      areaName: "Zamalek",
      city: "Cairo",
      countryCode: "EG",
      eventDate: "2027-05-02",
      timeZone: "Africa/Cairo",
      capacity: 3,
      audience: "everyone",
      householdDetails: "Family",
      description: "Listing to be stop-hidden and later restored.",
    }),
  });
  const stopHiddenListingId = stopHiddenRes.body.id;

  // Guest submits a pending request on reviewerHiddenListing BEFORE reviewer hides it
  const preHideRequest = await apiJson<{ id: string }>(
    api.url,
    `/api/listings/${reviewerHiddenListingId}/bookings`,
    guest,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 1, groupAdults: 1, groupChildren: 0, note: "Before hide" }),
    },
  );
  assert.equal(preHideRequest.status, 201);

  // Guest reports reviewerHiddenListing
  const listingReport = await apiJson<{ id: string }>(api.url, "/api/reports", guest, {
    method: "POST",
    body: JSON.stringify({
      targetType: "listing",
      listingId: reviewerHiddenListingId,
      reason: "misleading",
      note: "Details look misleading.",
    }),
  });
  assert.equal(listingReport.status, 201);

  // Participant cannot access reviewer queue (403)
  const forbiddenQueue = await apiJson<{ code: string }>(api.url, "/api/review/reports", guest);
  assert.equal(forbiddenQueue.status, 403);
  assert.equal(forbiddenQueue.body.code, "reviewer_required");

  // Reviewer hides the reported listing
  const hiddenAction = await apiJson<{ hiddenReason: string }>(
    api.url,
    `/api/review/listings/${reviewerHiddenListingId}/hide`,
    reviewer,
    {
      method: "POST",
      body: JSON.stringify({
        reason: "Confirmed misleading details.",
        reportId: listingReport.body.id,
      }),
    },
  );
  assert.equal(hiddenAction.status, 200);
  assert.equal(hiddenAction.body.hiddenReason, "reviewer_hide");

  // New request on reviewer-hidden listing is blocked
  const postHideRequest = await apiJson<{ code: string }>(
    api.url,
    `/api/listings/${reviewerHiddenListingId}/bookings`,
    outsider,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 1, groupAdults: 1, groupChildren: 0, note: "After hide" }),
    },
  );
  assert.equal(postHideRequest.status, 409);

  // Existing hold on reviewer-hidden listing STILL continues under normal rules (host can accept!)
  const acceptExisting = await apiJson<{ status: string }>(
    api.url,
    `/api/bookings/${preHideRequest.body.id}/accept`,
    host,
    { method: "POST" },
  );
  assert.equal(acceptExisting.status, 200);
  assert.equal(acceptExisting.body.status, "confirmed");

  // Host also holds a pending request on otherHost's 1-seat listing (capacity must be released on stop!)
  const otherListing = await apiJson<{ id: string }>(api.url, "/api/listings/seats", otherHost, {
    method: "POST",
    body: JSON.stringify({
      areaPlaceId: `osm:oth-${randomUUID().slice(0, 8)}`,
      areaName: "Dokki",
      city: "Cairo",
      countryCode: "EG",
      eventDate: "2027-05-03",
      timeZone: "Africa/Cairo",
      capacity: 1,
      audience: "everyone",
      householdDetails: "Small table",
      description: "One seat available.",
    }),
  });
  const outboundReq = await apiJson<{ id: string }>(
    api.url,
    `/api/listings/${otherListing.body.id}/bookings`,
    host,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 1, groupAdults: 1, groupChildren: 0, note: "Host as guest" }),
    },
  );
  assert.equal(outboundReq.status, 201);

  // Share location v1 in the confirmed chat, report v1, then correct to v2!
  const chatRow = await pool.query<{ id: string }>(
    `select id from reservation_chats where booking_id = $1`,
    [preHideRequest.body.id],
  );
  const chatId = chatRow.rows[0]!.id;

  await apiJson(api.url, `/api/chats/${chatId}/messages`, guest, {
    method: "POST",
    body: JSON.stringify({ clientSendId: randomUUID(), body: "Hello host" }),
  });

  const locV1 = await apiJson<{ locationCard: { versionId: string; versionNumber: number } }>(
    api.url,
    `/api/chats/${chatId}/location`,
    host,
    {
      method: "POST",
      body: JSON.stringify({
        label: "Wrong Alley v1",
        latitude: 30.051,
        longitude: 31.211,
        arrivalTime: "17:45",
        note: "First pin",
        confirmed: true,
      }),
    },
  );
  assert.equal(locV1.status, 201);

  // Generic chat report MUST omit structured location card
  const genericChatReport = await apiJson<{ id: string }>(api.url, "/api/reports", guest, {
    method: "POST",
    body: JSON.stringify({
      targetType: "chat",
      chatId,
      reason: "harassment",
      note: "Rude message.",
    }),
  });
  assert.equal(genericChatReport.status, 201);

  // Explicit location-card report preserves v1
  const locCardReport = await apiJson<{ id: string }>(api.url, "/api/reports", guest, {
    method: "POST",
    body: JSON.stringify({
      targetType: "location_card",
      chatId,
      locationVersionId: locV1.body.locationCard.versionId,
      reason: "wrong_location",
      note: "Pin v1 was unsafe.",
    }),
  });
  assert.equal(locCardReport.status, 201);

  // Host corrects location card to v2
  const locV2 = await apiJson<{ locationCard: { versionNumber: number } }>(
    api.url,
    `/api/chats/${chatId}/location`,
    host,
    {
      method: "POST",
      body: JSON.stringify({
        label: "Corrected Gate v2",
        latitude: 30.062,
        longitude: 31.222,
        arrivalTime: "17:50",
        note: "Second pin",
        confirmed: true,
      }),
    },
  );
  assert.equal(locV2.status, 201);
  assert.equal(locV2.body.locationCard.versionNumber, 2);

  // Reviewer stops host
  const stopRes = await apiJson<{
    hiddenListingIds: string[];
    closedPendingBookingIds: string[];
    cancelledConfirmedBookingIds: string[];
  }>(api.url, `/api/review/accounts/${host.accountId}/stop`, reviewer, {
    method: "POST",
    body: JSON.stringify({ reason: "Safety concern", reportId: locCardReport.body.id }),
  });
  assert.equal(stopRes.status, 200);
  assert.deepEqual(stopRes.body.hiddenListingIds, [stopHiddenListingId]);
  assert.ok(stopRes.body.closedPendingBookingIds.includes(outboundReq.body.id));
  assert.ok(stopRes.body.cancelledConfirmedBookingIds.includes(preHideRequest.body.id));

  // Capacity on otherHost's 1-seat listing was released -> outsider can now book it!
  const rebooked = await apiJson<{ id: string }>(
    api.url,
    `/api/listings/${otherListing.body.id}/bookings`,
    outsider,
    {
      method: "POST",
      body: JSON.stringify({ quantity: 1, groupAdults: 1, groupChildren: 0, note: "Now open" }),
    },
  );
  assert.equal(rebooked.status, 201);

  // Stopped host can STILL report their existing chat!
  const stoppedReport = await apiJson<{ id: string }>(api.url, "/api/reports", host, {
    method: "POST",
    body: JSON.stringify({
      targetType: "chat",
      chatId,
      reason: "other",
      note: "Reporting from stopped account.",
    }),
  });
  assert.equal(stoppedReport.status, 201);

  // Verify reviewer sees v1 in location_card report and NO locationCard in generic chat report
  const queueRes = await apiJson<{
    reports: Array<{
      id: string;
      targetType: string;
      evidenceSnapshot: Record<string, unknown>;
    }>;
  }>(api.url, "/api/review/reports", reviewer);
  assert.equal(queueRes.status, 200);
  const genericEntry = queueRes.body.reports.find((r) => r.id === genericChatReport.body.id);
  const locEntry = queueRes.body.reports.find((r) => r.id === locCardReport.body.id);
  assert.ok(genericEntry);
  assert.ok(locEntry);
  assert.equal("locationCard" in genericEntry.evidenceSnapshot, false);
  const savedLoc = locEntry.evidenceSnapshot.locationCard as { label: string; versionNumber: number };
  assert.equal(savedLoc.label, "Wrong Alley v1");
  assert.equal(savedLoc.versionNumber, 1);

  // Reviewer reactivates host -> ONLY stopHiddenListingId is restored; reviewerHiddenListingId stays hidden!
  const reactivateRes = await apiJson<{ restoredListingIds: string[] }>(
    api.url,
    `/api/review/accounts/${host.accountId}/reactivate`,
    reviewer,
    { method: "POST", body: JSON.stringify({ reason: "Appeal approved." }) },
  );
  assert.equal(reactivateRes.status, 200);
  assert.deepEqual(reactivateRes.body.restoredListingIds, [stopHiddenListingId]);

  const listingStates = await pool.query<{ id: string; status: string; hidden_reason: string | null }>(
    `select id, status, hidden_reason from listing_registry where id = any($1::uuid[])`,
    [[reviewerHiddenListingId, stopHiddenListingId]],
  );
  const byListing = new Map(listingStates.rows.map((r) => [r.id, r]));
  assert.equal(byListing.get(stopHiddenListingId)?.status, "published");
  assert.equal(byListing.get(stopHiddenListingId)?.hidden_reason, null);
  assert.equal(byListing.get(reviewerHiddenListingId)?.status, "hidden");
  assert.equal(byListing.get(reviewerHiddenListingId)?.hidden_reason, "reviewer_hide");

  // Admin role management: reviewer gets 403, admin grants & revokes reviewer role
  const reviewerAdminAttempt = await apiJson<{ code: string }>(
    api.url,
    "/api/review/admin/accounts",
    reviewer,
  );
  assert.equal(reviewerAdminAttempt.status, 403);
  assert.equal(reviewerAdminAttempt.body.code, "admin_required");

  const grantRes = await apiJson<{ role: string }>(
    api.url,
    `/api/review/admin/accounts/${outsider.accountId}/reviewer`,
    admin,
    { method: "POST", body: JSON.stringify({ grant: true, reason: "Promote to reviewer" }) },
  );
  assert.equal(grantRes.status, 200);
  assert.equal(grantRes.body.role, "reviewer");

  const outsiderQueue = await apiJson<{ reports: unknown[] }>(
    api.url,
    "/api/review/reports",
    outsider,
  );
  assert.equal(outsiderQueue.status, 200);

  const revokeRes = await apiJson<{ role: string }>(
    api.url,
    `/api/review/admin/accounts/${outsider.accountId}/reviewer`,
    admin,
    { method: "POST", body: JSON.stringify({ grant: false, reason: "Revoke reviewer access" }) },
  );
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.body.role, "participant");
});
