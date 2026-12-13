import type { Pool, PoolClient } from "pg";
import { insertNotificationInTx } from "./chat-service";

export type AccountRole = "participant" | "reviewer" | "admin";
export type ReportTargetType = "listing" | "chat" | "location_card";
export type ReportStatus = "open" | "dismissed" | "actioned";

export class EnforcementError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "EnforcementError";
  }
}

type Db = Pick<Pool, "connect" | "query">;

async function inTransaction<T>(
  pool: Pick<Pool, "connect">,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

interface LockedAccountRow {
  id: string;
  public_code: string;
  role: AccountRole;
  account_status: "active" | "stopped";
  gender: string | null;
  profile_status: string | null;
  adult_confirmed_at: Date | null;
  reactivated_at: Date | null;
}

async function lockAccountsInOrder(
  client: PoolClient,
  ids: string[],
): Promise<LockedAccountRow[]> {
  const sorted = [...new Set(ids)].sort();
  if (sorted.length === 0) return [];
  const result = await client.query<LockedAccountRow>(
    `select id, public_code, role, account_status, gender, profile_status,
            adult_confirmed_at, reactivated_at
     from accounts
     where id = any($1::uuid[])
     order by id
     for update`,
    [sorted],
  );
  if (result.rows.length !== sorted.length) {
    throw new EnforcementError("Account not found.", 404, "account_not_found");
  }
  return result.rows;
}

async function assertReviewerOrAdmin(
  client: PoolClient,
  actorAccountId: string,
): Promise<LockedAccountRow> {
  const result = await client.query<LockedAccountRow>(
    `select id, public_code, role, account_status, gender, profile_status,
            adult_confirmed_at, reactivated_at
     from accounts
     where id = $1
     for update`,
    [actorAccountId],
  );
  const actor = result.rows[0];
  if (!actor) throw new EnforcementError("Account not found.", 404, "account_not_found");
  if (actor.account_status !== "active") {
    throw new EnforcementError("Your account is paused.", 403, "account_stopped");
  }
  if (actor.role !== "reviewer" && actor.role !== "admin") {
    throw new EnforcementError("Reviewer access is required.", 403, "reviewer_required");
  }
  return actor;
}

async function assertAdmin(
  client: PoolClient,
  actorAccountId: string,
): Promise<LockedAccountRow> {
  const actor = await assertReviewerOrAdmin(client, actorAccountId);
  if (actor.role !== "admin") {
    throw new EnforcementError("Admin access is required.", 403, "admin_required");
  }
  return actor;
}

export interface AccountRatingStats {
  qualifyingReservationCount: number;
  ratingCount: number;
  ratingSum: number;
  exactAverage: number | null;
  belowThreshold: boolean;
}

export function isScoreBelowThreshold(
  qualifyingReservationCount: number,
  ratingCount: number,
  ratingSum: number,
): boolean {
  // Exact rational comparison: average < 3.5 iff 2 * sum < 7 * count
  return qualifyingReservationCount >= 3 && ratingCount > 0 && ratingSum * 2 < ratingCount * 7;
}

export async function getAccountRatingStatsInTx(
  client: PoolClient,
  accountId: string,
): Promise<AccountRatingStats> {
  const qualifyingRes = await client.query<{ count: number }>(
    `select count(*)::int as count
     from bookings b
     join listing_registry l on l.id = b.listing_id
     where b.status = 'confirmed'
       and b.rating_eligible_at <= now()
       and (b.requester_account_id = $1 or l.owner_account_id = $1)`,
    [accountId],
  );
  const ratingsRes = await client.query<{ count: number; sum: number }>(
    `select count(*)::int as count, coalesce(sum(score), 0)::int as sum
     from ratings
     where rated_account_id = $1`,
    [accountId],
  );
  const qualifyingReservationCount = qualifyingRes.rows[0]?.count ?? 0;
  const ratingCount = ratingsRes.rows[0]?.count ?? 0;
  const ratingSum = ratingsRes.rows[0]?.sum ?? 0;
  const exactAverage =
    ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(4)) : null;

  return {
    qualifyingReservationCount,
    ratingCount,
    ratingSum,
    exactAverage,
    belowThreshold: isScoreBelowThreshold(
      qualifyingReservationCount,
      ratingCount,
      ratingSum,
    ),
  };
}

async function appendAuditLogInTx(
  client: PoolClient,
  input: {
    actorType: "system" | "reviewer" | "admin";
    actorAccountId: string | null;
    action:
      | "report_dismissed"
      | "listing_hidden"
      | "account_stopped_auto"
      | "account_stopped_reviewer"
      | "account_reactivated"
      | "reviewer_role_granted"
      | "reviewer_role_revoked";
    targetType: "report" | "listing" | "account";
    targetId: string;
    reportId?: string | null;
    reason: string;
    priorState: Record<string, unknown>;
    resultingState: Record<string, unknown>;
    evidence?: Record<string, unknown>;
  },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `insert into enforcement_audit_logs
       (actor_type, actor_account_id, action, target_type, target_id,
        report_id, reason, prior_state, resulting_state, evidence)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)
     returning id`,
    [
      input.actorType,
      input.actorAccountId,
      input.action,
      input.targetType,
      input.targetId,
      input.reportId ?? null,
      input.reason,
      JSON.stringify(input.priorState),
      JSON.stringify(input.resultingState),
      JSON.stringify(input.evidence ?? {}),
    ],
  );
  return result.rows[0]!.id;
}

export interface StopAccountResult {
  accountId: string;
  alreadyStopped: boolean;
  hiddenListingIds: string[];
  closedPendingBookingIds: string[];
  cancelledConfirmedBookingIds: string[];
  auditLogId: string | null;
}

export async function stopAccountInTx(
  client: PoolClient,
  input: {
    targetAccountId: string;
    actorType: "system" | "reviewer" | "admin";
    actorAccountId: string | null;
    reason: string;
    reportId?: string | null;
    evidence?: Record<string, unknown>;
  },
): Promise<StopAccountResult> {
  const targetRes = await client.query<LockedAccountRow>(
    `select id, public_code, role, account_status, gender, profile_status,
            adult_confirmed_at, reactivated_at
     from accounts
     where id = $1
     for update`,
    [input.targetAccountId],
  );
  const target = targetRes.rows[0];
  if (!target) {
    throw new EnforcementError("Account not found.", 404, "account_not_found");
  }
  if (target.account_status === "stopped") {
    return {
      accountId: target.id,
      alreadyStopped: true,
      hiddenListingIds: [],
      closedPendingBookingIds: [],
      cancelledConfirmedBookingIds: [],
      auditLogId: null,
    };
  }

  await client.query(
    `update accounts set account_status = 'stopped' where id = $1`,
    [target.id],
  );

  // Hide open offers owned by the stopped account, preserving any prior reviewer_hide
  const hiddenListings = await client.query<{ id: string }>(
    `update listing_registry
     set status = 'hidden',
         hidden_reason = 'account_stop',
         hidden_at = now(),
         updated_at = now()
     where owner_account_id = $1
       and status = 'published'
     returning id`,
    [target.id],
  );
  const hiddenListingIds = hiddenListings.rows.map((r) => r.id);

  // Lock and close all inbound and outbound pending/counteroffered requests
  const pendingBookings = await client.query<{
    id: string;
    requester_account_id: string;
    owner_account_id: string;
  }>(
    `select b.id, b.requester_account_id, l.owner_account_id
     from bookings b
     join listing_registry l on l.id = b.listing_id
     where b.status in ('pending', 'counteroffered')
       and (b.requester_account_id = $1 or l.owner_account_id = $1)
     order by b.id
     for update of b`,
    [target.id],
  );

  const closedPendingBookingIds: string[] = [];
  for (const row of pendingBookings.rows) {
    await client.query(
      `update bookings
       set status = 'cancelled',
           held_quantity = 0,
           counteroffer_quantity = null,
           cancelled_at = now(),
           updated_at = now()
       where id = $1`,
      [row.id],
    );
    closedPendingBookingIds.push(row.id);

    const counterpartId =
      row.requester_account_id === target.id
        ? row.owner_account_id
        : row.requester_account_id;
    await insertNotificationInTx(client, {
      recipientAccountId: counterpartId,
      eventKey: `booking_cancelled_account_stop:${row.id}`,
      category: "request",
      eventType: "booking_cancelled_account_stop",
      bookingId: row.id,
      actorPublicCode: target.public_code,
    });
  }

  // Cancel confirmed bookings that have NOT yet qualified (rating_eligible_at > now())
  // Preserve already-qualified confirmed bookings and their ratings!
  const unqualConfirmed = await client.query<{
    id: string;
    requester_account_id: string;
    owner_account_id: string;
    chat_id: string | null;
  }>(
    `select b.id, b.requester_account_id, l.owner_account_id, c.id as chat_id
     from bookings b
     join listing_registry l on l.id = b.listing_id
     left join reservation_chats c on c.booking_id = b.id
     where b.status = 'confirmed'
       and b.rating_eligible_at > now()
       and (b.requester_account_id = $1 or l.owner_account_id = $1)
     order by b.id
     for update of b`,
    [target.id],
  );

  const cancelledConfirmedBookingIds: string[] = [];
  for (const row of unqualConfirmed.rows) {
    await client.query(
      `update bookings
       set status = 'cancelled',
           held_quantity = 0,
           cancelled_at = now(),
           updated_at = now()
       where id = $1`,
      [row.id],
    );
    await client.query(
      `insert into booking_events (booking_id, event_type, actor_account_id, payload)
       values ($1, 'booking_cancelled_account_stop', $2, jsonb_build_object('stopped_account_id', $3::text))
       on conflict (booking_id, event_type) do nothing`,
      [row.id, input.actorAccountId, target.id],
    );
    cancelledConfirmedBookingIds.push(row.id);

    const counterpartId =
      row.requester_account_id === target.id
        ? row.owner_account_id
        : row.requester_account_id;
    await insertNotificationInTx(client, {
      recipientAccountId: counterpartId,
      eventKey: `booking_cancelled_account_stop:${row.id}`,
      category: "request",
      eventType: "booking_cancelled_account_stop",
      bookingId: row.id,
      chatId: row.chat_id,
      actorPublicCode: target.public_code,
    });
  }

  const auditLogId = await appendAuditLogInTx(client, {
    actorType: input.actorType,
    actorAccountId: input.actorAccountId,
    action:
      input.actorType === "system"
        ? "account_stopped_auto"
        : "account_stopped_reviewer",
    targetType: "account",
    targetId: target.id,
    reportId: input.reportId ?? null,
    reason: input.reason,
    priorState: { accountStatus: "active" },
    resultingState: {
      accountStatus: "stopped",
      hiddenListingIds,
      closedPendingBookingIds,
      cancelledConfirmedBookingIds,
    },
    evidence: input.evidence ?? {},
  });

  return {
    accountId: target.id,
    alreadyStopped: false,
    hiddenListingIds,
    closedPendingBookingIds,
    cancelledConfirmedBookingIds,
    auditLogId,
  };
}

export async function evaluateDueAutoStopsInTx(
  client: PoolClient,
): Promise<{ accountsAutoStopped: number }> {
  // Only evaluate active accounts that have NOT been manually reactivated since their ratings.
  // After manual reactivation, only a NEW valid rating triggers a fresh automatic stop check.
  const candidates = await client.query<{ id: string }>(
    `select a.id
     from accounts a
     where a.account_status = 'active'
       and (
         a.reactivated_at is null
         or exists (
           select 1 from ratings r
           where r.rated_account_id = a.id
             and r.created_at > a.reactivated_at
         )
       )
       and (
         select count(*)
         from bookings b
         join listing_registry l on l.id = b.listing_id
         where b.status = 'confirmed'
           and b.rating_eligible_at <= now()
           and (b.requester_account_id = a.id or l.owner_account_id = a.id)
       ) >= 3
       and exists (
         select 1 from ratings r where r.rated_account_id = a.id
       )
     order by a.id`,
  );

  let accountsAutoStopped = 0;
  for (const row of candidates.rows) {
    const stats = await getAccountRatingStatsInTx(client, row.id);
    if (!stats.belowThreshold) continue;
    const stopResult = await stopAccountInTx(client, {
      targetAccountId: row.id,
      actorType: "system",
      actorAccountId: null,
      reason: "Automatic stop: average rating fell below 3.5 across at least 3 qualifying bookings.",
      evidence: {
        trigger: "qualification_sweep",
        qualifyingReservationCount: stats.qualifyingReservationCount,
        ratingCount: stats.ratingCount,
        ratingSum: stats.ratingSum,
        exactAverage: stats.exactAverage,
      },
    });
    if (!stopResult.alreadyStopped) {
      accountsAutoStopped += 1;
    }
  }

  return { accountsAutoStopped };
}

export interface SubmitRatingResult {
  rating: {
    id: string;
    bookingId: string;
    score: number;
    createdAt: string;
  };
  deduplicated: boolean;
  autoStopped: boolean;
}

export async function submitBookingRating(
  pool: Pick<Pool, "connect">,
  raterAccountId: string,
  bookingId: string,
  score: number,
): Promise<SubmitRatingResult> {
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new EnforcementError("Rating score must be an integer from 1 to 5.", 400, "invalid_score");
  }

  return inTransaction(pool, async (client) => {
    const preflight = await client.query<{
      id: string;
      status: string;
      requester_account_id: string;
      owner_account_id: string;
      rating_eligible_at: Date;
    }>(
      `select b.id, b.status, b.requester_account_id, l.owner_account_id, b.rating_eligible_at
       from bookings b
       join listing_registry l on l.id = b.listing_id
       where b.id = $1`,
      [bookingId],
    );
    const refs = preflight.rows[0];
    if (!refs) {
      throw new EnforcementError("Booking not found.", 404, "booking_not_found");
    }
    if (
      raterAccountId !== refs.requester_account_id &&
      raterAccountId !== refs.owner_account_id
    ) {
      throw new EnforcementError(
        "Only booking participants can submit a rating.",
        403,
        "not_booking_participant",
      );
    }

    const ratedAccountId =
      raterAccountId === refs.requester_account_id
        ? refs.owner_account_id
        : refs.requester_account_id;

    // Serialize competing rating, stop, and booking writes in deterministic account order
    const lockedAccounts = await lockAccountsInOrder(client, [
      raterAccountId,
      ratedAccountId,
    ]);
    const rater = lockedAccounts.find((a) => a.id === raterAccountId)!;
    const rated = lockedAccounts.find((a) => a.id === ratedAccountId)!;

    if (rater.account_status !== "active") {
      throw new EnforcementError("Your account is paused.", 403, "account_stopped");
    }
    if (!rater.adult_confirmed_at || !rater.gender || !rater.profile_status) {
      throw new EnforcementError(
        "Complete your participant profile before rating.",
        403,
        "profile_incomplete",
      );
    }

    const bookingRes = await client.query<{
      id: string;
      status: string;
      rating_eligible_at: Date;
    }>(
      `select id, status, rating_eligible_at from bookings where id = $1 for update`,
      [bookingId],
    );
    const booking = bookingRes.rows[0];
    if (!booking) {
      throw new EnforcementError("Booking not found.", 404, "booking_not_found");
    }
    if (booking.status !== "confirmed") {
      throw new EnforcementError(
        "Only confirmed reservations can be rated.",
        409,
        "booking_not_ratable",
      );
    }
    if (new Date() < booking.rating_eligible_at) {
      throw new EnforcementError(
        "Ratings open once this reservation qualifies.",
        409,
        "rating_not_open_yet",
      );
    }

    const inserted = await client.query<{
      id: string;
      booking_id: string;
      score: number;
      created_at: Date;
    }>(
      `insert into ratings (booking_id, rater_account_id, rated_account_id, score)
       values ($1, $2, $3, $4)
       on conflict (booking_id, rater_account_id) do nothing
       returning id, booking_id, score, created_at`,
      [bookingId, raterAccountId, ratedAccountId, score],
    );

    if (!inserted.rows[0]) {
      const existing = await client.query<{
        id: string;
        booking_id: string;
        score: number;
        created_at: Date;
      }>(
        `select id, booking_id, score, created_at
         from ratings
         where booking_id = $1 and rater_account_id = $2`,
        [bookingId, raterAccountId],
      );
      const row = existing.rows[0]!;
      return {
        rating: {
          id: row.id,
          bookingId: row.booking_id,
          score: row.score,
          createdAt: row.created_at.toISOString(),
        },
        deduplicated: true,
        autoStopped: false,
      };
    }

    const createdRow = inserted.rows[0];
    let autoStopped = false;
    if (rated.account_status === "active") {
      const stats = await getAccountRatingStatsInTx(client, ratedAccountId);
      if (stats.belowThreshold) {
        const stopResult = await stopAccountInTx(client, {
          targetAccountId: ratedAccountId,
          actorType: "system",
          actorAccountId: null,
          reason:
            "Automatic stop: new rating brought or kept average below 3.5 across at least 3 qualifying bookings.",
          evidence: {
            trigger: "new_rating",
            ratingId: createdRow.id,
            bookingId,
            qualifyingReservationCount: stats.qualifyingReservationCount,
            ratingCount: stats.ratingCount,
            ratingSum: stats.ratingSum,
            exactAverage: stats.exactAverage,
          },
        });
        autoStopped = !stopResult.alreadyStopped;
      }
    }

    return {
      rating: {
        id: createdRow.id,
        bookingId: createdRow.booking_id,
        score: createdRow.score,
        createdAt: createdRow.created_at.toISOString(),
      },
      deduplicated: false,
      autoStopped,
    };
  });
}

export interface CreateReportInput {
  targetType: ReportTargetType;
  listingId?: string;
  chatId?: string;
  locationVersionId?: string;
  reason: string;
  note?: string;
}

export async function createReport(
  pool: Pick<Pool, "connect">,
  reporterAccountId: string,
  input: CreateReportInput,
) {
  const trimmedReason = input.reason.trim();
  const trimmedNote = (input.note ?? "").trim();
  if (!trimmedReason || trimmedReason.length > 80) {
    throw new EnforcementError("Select a valid report reason.", 400, "invalid_reason");
  }
  if (trimmedNote.length > 1000) {
    throw new EnforcementError("Report note must be 1000 characters or fewer.", 400, "invalid_note");
  }

  return inTransaction(pool, async (client) => {
    const reporterRes = await client.query<LockedAccountRow>(
      `select id, public_code, role, account_status, gender, profile_status,
              adult_confirmed_at, reactivated_at
       from accounts where id = $1`,
      [reporterAccountId],
    );
    const reporter = reporterRes.rows[0];
    if (!reporter) throw new EnforcementError("Account not found.", 404, "account_not_found");

    if (input.targetType === "listing") {
      if (reporter.account_status !== "active") {
        throw new EnforcementError("Your account is paused.", 403, "account_stopped");
      }
      if (!reporter.adult_confirmed_at || !reporter.gender || !reporter.profile_status) {
        throw new EnforcementError(
          "Complete your participant profile before reporting a listing.",
          403,
          "profile_incomplete",
        );
      }
      if (!input.listingId) {
        throw new EnforcementError("A listing ID is required.", 400, "listing_id_required");
      }

      const listingRes = await client.query<{
        id: string;
        owner_account_id: string;
        owner_public_code: string;
        type: string;
        status: string;
        area_name: string;
        city: string;
        country_code: string;
        event_date: string;
        seat_description: string | null;
        food_details: string | null;
        table_name: string | null;
        table_description: string | null;
        place_name: string | null;
      }>(
        `select l.id, l.owner_account_id, a.public_code as owner_public_code,
                l.type, l.status, l.area_name, l.city, l.country_code,
                l.event_date::text as event_date,
                s.description as seat_description,
                m.food_details,
                r.table_name, r.description as table_description, r.place_name
         from listing_registry l
         join accounts a on a.id = l.owner_account_id
         left join seat_offers s on s.listing_id = l.id
         left join meal_offers m on m.listing_id = l.id
         left join rahman_tables r on r.listing_id = l.id
         where l.id = $1`,
        [input.listingId],
      );
      const listing = listingRes.rows[0];
      if (!listing) {
        throw new EnforcementError("Listing not found.", 404, "listing_not_found");
      }
      if (listing.owner_account_id === reporterAccountId) {
        throw new EnforcementError("You cannot report your own listing.", 400, "cannot_report_self");
      }

      const snapshot = {
        kind: "listing",
        listingId: listing.id,
        type: listing.type,
        status: listing.status,
        hostPublicCode: listing.owner_public_code,
        areaName: listing.area_name,
        city: listing.city,
        countryCode: listing.country_code,
        eventDate: listing.event_date,
        title: listing.table_name ?? null,
        description:
          listing.seat_description ?? listing.food_details ?? listing.table_description ?? "",
        publicPlaceName: listing.place_name ?? null,
        capturedAt: new Date().toISOString(),
      };

      const inserted = await client.query<{ id: string; created_at: Date }>(
        `insert into reports
           (reporter_account_id, reported_account_id, target_type, listing_id,
            reason, note, evidence_snapshot)
         values ($1, $2, 'listing', $3, $4, $5, $6::jsonb)
         returning id, created_at`,
        [
          reporterAccountId,
          listing.owner_account_id,
          listing.id,
          trimmedReason,
          trimmedNote,
          JSON.stringify(snapshot),
        ],
      );
      return {
        id: inserted.rows[0]!.id,
        targetType: "listing" as const,
        status: "open" as const,
        createdAt: inserted.rows[0]!.created_at.toISOString(),
      };
    }

    // Chat or location_card report: stopped accounts ARE allowed to report their existing chats!
    if (!input.chatId) {
      throw new EnforcementError("A chat ID is required.", 400, "chat_id_required");
    }

    const chatRes = await client.query<{
      id: string;
      booking_id: string;
      listing_id: string;
      listing_type: string;
      booking_status: string;
      host_account_id: string;
      guest_account_id: string;
      host_public_code: string;
      guest_public_code: string;
    }>(
      `select c.id, c.booking_id, b.listing_id,
              case when b.volunteer_role_id is not null then 'volunteer' else l.type end as listing_type,
              b.status as booking_status,
              c.host_account_id, c.guest_account_id,
              host.public_code as host_public_code,
              guest.public_code as guest_public_code
       from reservation_chats c
       join bookings b on b.id = c.booking_id
       join listing_registry l on l.id = b.listing_id
       join accounts host on host.id = c.host_account_id
       join accounts guest on guest.id = c.guest_account_id
       where c.id = $1`,
      [input.chatId],
    );
    const chat = chatRes.rows[0];
    if (!chat) {
      throw new EnforcementError("Reservation chat not found.", 404, "chat_not_found");
    }
    if (
      reporterAccountId !== chat.host_account_id &&
      reporterAccountId !== chat.guest_account_id
    ) {
      throw new EnforcementError(
        "Only chat participants can report this chat.",
        403,
        "not_chat_participant",
      );
    }

    const reportedAccountId =
      reporterAccountId === chat.host_account_id
        ? chat.guest_account_id
        : chat.host_account_id;

    const messagesRes = await client.query<{
      id: string;
      sender_public_code: string;
      body: string;
      created_at: Date;
    }>(
      `select m.id, a.public_code as sender_public_code, m.body, m.created_at
       from chat_messages m
       join accounts a on a.id = m.sender_account_id
       where m.chat_id = $1
       order by m.created_at asc, m.id asc
       limit 200`,
      [chat.id],
    );

    const messageSnapshots = messagesRes.rows.map((m) => ({
      id: m.id,
      senderPublicCode: m.sender_public_code,
      body: m.body,
      createdAt: m.created_at.toISOString(),
    }));

    if (input.targetType === "chat") {
      // Explicitly OMIT structured location card from generic chat reports
      const snapshot = {
        kind: "chat",
        chatId: chat.id,
        bookingId: chat.booking_id,
        listingId: chat.listing_id,
        listingType: chat.listing_type,
        bookingStatus: chat.booking_status,
        hostPublicCode: chat.host_public_code,
        guestPublicCode: chat.guest_public_code,
        messages: messageSnapshots,
        capturedAt: new Date().toISOString(),
      };
      const inserted = await client.query<{ id: string; created_at: Date }>(
        `insert into reports
           (reporter_account_id, reported_account_id, target_type, listing_id, chat_id,
            reason, note, evidence_snapshot)
         values ($1, $2, 'chat', $3, $4, $5, $6, $7::jsonb)
         returning id, created_at`,
        [
          reporterAccountId,
          reportedAccountId,
          chat.listing_id,
          chat.id,
          trimmedReason,
          trimmedNote,
          JSON.stringify(snapshot),
        ],
      );
      return {
        id: inserted.rows[0]!.id,
        targetType: "chat" as const,
        status: "open" as const,
        createdAt: inserted.rows[0]!.created_at.toISOString(),
      };
    }

    // Explicit location_card report: preserve the EXACT reported location version!
    const locRes = input.locationVersionId
      ? await client.query<{
          id: string;
          version_number: number;
          label: string;
          latitude: number;
          longitude: number;
          arrival_time: string;
          note: string;
          created_at: Date;
          shared_by_public_code: string;
        }>(
          `select lv.id, lv.version_number, lv.label, lv.latitude, lv.longitude,
                  lv.arrival_time::text as arrival_time, lv.note, lv.created_at,
                  a.public_code as shared_by_public_code
           from chat_location_versions lv
           join accounts a on a.id = lv.shared_by_account_id
           where lv.id = $1 and lv.chat_id = $2`,
          [input.locationVersionId, chat.id],
        )
      : await client.query<{
          id: string;
          version_number: number;
          label: string;
          latitude: number;
          longitude: number;
          arrival_time: string;
          note: string;
          created_at: Date;
          shared_by_public_code: string;
        }>(
          `select lv.id, lv.version_number, lv.label, lv.latitude, lv.longitude,
                  lv.arrival_time::text as arrival_time, lv.note, lv.created_at,
                  a.public_code as shared_by_public_code
           from chat_location_versions lv
           join accounts a on a.id = lv.shared_by_account_id
           where lv.chat_id = $1
           order by lv.version_number desc
           limit 1`,
          [chat.id],
        );

    const loc = locRes.rows[0];
    if (!loc) {
      throw new EnforcementError(
        "No shared location card version found to report on this chat.",
        404,
        "location_version_not_found",
      );
    }

    const snapshot = {
      kind: "location_card",
      chatId: chat.id,
      bookingId: chat.booking_id,
      listingId: chat.listing_id,
      listingType: chat.listing_type,
      bookingStatus: chat.booking_status,
      hostPublicCode: chat.host_public_code,
      guestPublicCode: chat.guest_public_code,
      locationCard: {
        versionId: loc.id,
        versionNumber: loc.version_number,
        label: loc.label,
        latitude: loc.latitude,
        longitude: loc.longitude,
        arrivalTime: loc.arrival_time.slice(0, 5),
        note: loc.note,
        sharedAt: loc.created_at.toISOString(),
        sharedByPublicCode: loc.shared_by_public_code,
      },
      messages: messageSnapshots,
      capturedAt: new Date().toISOString(),
    };

    const inserted = await client.query<{ id: string; created_at: Date }>(
      `insert into reports
         (reporter_account_id, reported_account_id, target_type, listing_id, chat_id,
          location_version_id, reason, note, evidence_snapshot)
       values ($1, $2, 'location_card', $3, $4, $5, $6, $7, $8::jsonb)
       returning id, created_at`,
      [
        reporterAccountId,
        reportedAccountId,
        chat.listing_id,
        chat.id,
        loc.id,
        trimmedReason,
        trimmedNote,
        JSON.stringify(snapshot),
      ],
    );

    return {
      id: inserted.rows[0]!.id,
      targetType: "location_card" as const,
      status: "open" as const,
      createdAt: inserted.rows[0]!.created_at.toISOString(),
    };
  });
}

export async function listReportsForReviewer(
  pool: Db,
  actorAccountId: string,
  statusFilter?: ReportStatus,
) {
  return inTransaction(pool, async (client) => {
    await assertReviewerOrAdmin(client, actorAccountId);

    const params: unknown[] = [];
    const whereClause = statusFilter ? `where r.status = $1` : "";
    if (statusFilter) params.push(statusFilter);

    const result = await client.query<{
      id: string;
      target_type: ReportTargetType;
      status: ReportStatus;
      reason: string;
      note: string;
      evidence_snapshot: Record<string, unknown>;
      listing_id: string | null;
      listing_status: string | null;
      listing_hidden_reason: string | null;
      chat_id: string | null;
      location_version_id: string | null;
      reporter_public_code: string;
      reported_account_id: string;
      reported_public_code: string;
      reported_account_status: "active" | "stopped";
      resolved_by_public_code: string | null;
      resolved_at: Date | null;
      resolution_note: string | null;
      created_at: Date;
    }>(
      `select r.id, r.target_type, r.status, r.reason, r.note, r.evidence_snapshot,
              r.listing_id, l.status as listing_status, l.hidden_reason as listing_hidden_reason,
              r.chat_id, r.location_version_id,
              reporter.public_code as reporter_public_code,
              r.reported_account_id,
              reported.public_code as reported_public_code,
              reported.account_status as reported_account_status,
              resolver.public_code as resolved_by_public_code,
              r.resolved_at, r.resolution_note, r.created_at
       from reports r
       join accounts reporter on reporter.id = r.reporter_account_id
       join accounts reported on reported.id = r.reported_account_id
       left join accounts resolver on resolver.id = r.resolved_by_account_id
       left join listing_registry l on l.id = r.listing_id
       ${whereClause}
       order by case when r.status = 'open' then 0 else 1 end, r.created_at desc
       limit 200`,
      params,
    );

    return result.rows.map((row) => ({
      id: row.id,
      targetType: row.target_type,
      status: row.status,
      reason: row.reason,
      note: row.note,
      evidenceSnapshot: row.evidence_snapshot,
      listingId: row.listing_id,
      listingStatus: row.listing_status,
      listingHiddenReason: row.listing_hidden_reason,
      chatId: row.chat_id,
      locationVersionId: row.location_version_id,
      reporterPublicCode: row.reporter_public_code,
      reportedAccountId: row.reported_account_id,
      reportedPublicCode: row.reported_public_code,
      reportedAccountStatus: row.reported_account_status,
      resolvedByPublicCode: row.resolved_by_public_code,
      resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
      resolutionNote: row.resolution_note,
      createdAt: row.created_at.toISOString(),
    }));
  });
}

export async function dismissReportByReviewer(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  reportId: string,
  reason: string,
) {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new EnforcementError("Provide a reason for dismissing this report.", 400, "reason_required");
  }
  return inTransaction(pool, async (client) => {
    const actor = await assertReviewerOrAdmin(client, actorAccountId);
    const reportRes = await client.query<{ id: string; status: ReportStatus }>(
      `select id, status from reports where id = $1 for update`,
      [reportId],
    );
    const report = reportRes.rows[0];
    if (!report) throw new EnforcementError("Report not found.", 404, "report_not_found");
    if (report.status !== "open") {
      throw new EnforcementError("This report is already resolved.", 409, "report_already_resolved");
    }

    await client.query(
      `update reports
       set status = 'dismissed',
           resolved_by_account_id = $2,
           resolved_at = now(),
           resolution_note = $3
       where id = $1`,
      [reportId, actor.id, trimmedReason],
    );

    const auditLogId = await appendAuditLogInTx(client, {
      actorType: actor.role === "admin" ? "admin" : "reviewer",
      actorAccountId: actor.id,
      action: "report_dismissed",
      targetType: "report",
      targetId: report.id,
      reportId: report.id,
      reason: trimmedReason,
      priorState: { status: report.status },
      resultingState: { status: "dismissed" },
    });

    return { reportId: report.id, status: "dismissed" as const, auditLogId };
  });
}

export async function hideListingByReviewer(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  listingId: string,
  input: { reason: string; reportId?: string },
) {
  const trimmedReason = input.reason.trim();
  if (!trimmedReason) {
    throw new EnforcementError("Provide a reason for hiding this listing.", 400, "reason_required");
  }

  return inTransaction(pool, async (client) => {
    const actor = await assertReviewerOrAdmin(client, actorAccountId);
    const listingRes = await client.query<{
      id: string;
      status: string;
      hidden_reason: string | null;
    }>(
      `select id, status, hidden_reason from listing_registry where id = $1 for update`,
      [listingId],
    );
    const listing = listingRes.rows[0];
    if (!listing) throw new EnforcementError("Listing not found.", 404, "listing_not_found");
    if (listing.status === "cancelled") {
      throw new EnforcementError("Canceled listings cannot be hidden.", 409, "listing_cancelled");
    }

    await client.query(
      `update listing_registry
       set status = 'hidden',
           hidden_reason = 'reviewer_hide',
           hidden_at = now(),
           updated_at = now()
       where id = $1`,
      [listingId],
    );

    if (input.reportId) {
      await client.query(
        `update reports
         set status = 'actioned',
             resolved_by_account_id = $2,
             resolved_at = now(),
             resolution_note = $3
         where id = $1 and status = 'open'`,
        [input.reportId, actor.id, trimmedReason],
      );
    }

    const auditLogId = await appendAuditLogInTx(client, {
      actorType: actor.role === "admin" ? "admin" : "reviewer",
      actorAccountId: actor.id,
      action: "listing_hidden",
      targetType: "listing",
      targetId: listing.id,
      reportId: input.reportId ?? null,
      reason: trimmedReason,
      priorState: { status: listing.status, hiddenReason: listing.hidden_reason },
      resultingState: { status: "hidden", hiddenReason: "reviewer_hide" },
    });

    return {
      listingId: listing.id,
      status: "hidden" as const,
      hiddenReason: "reviewer_hide" as const,
      auditLogId,
    };
  });
}

export async function stopAccountByReviewer(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  targetAccountId: string,
  input: { reason: string; reportId?: string },
) {
  const trimmedReason = input.reason.trim();
  if (!trimmedReason) {
    throw new EnforcementError("Provide a reason for stopping this account.", 400, "reason_required");
  }
  if (actorAccountId === targetAccountId) {
    throw new EnforcementError("You cannot stop your own account.", 400, "cannot_stop_self");
  }

  return inTransaction(pool, async (client) => {
    const actor = await assertReviewerOrAdmin(client, actorAccountId);
    const result = await stopAccountInTx(client, {
      targetAccountId,
      actorType: actor.role === "admin" ? "admin" : "reviewer",
      actorAccountId: actor.id,
      reason: trimmedReason,
      reportId: input.reportId ?? null,
    });

    if (input.reportId) {
      await client.query(
        `update reports
         set status = 'actioned',
             resolved_by_account_id = $2,
             resolved_at = now(),
             resolution_note = $3
         where id = $1 and status = 'open'`,
        [input.reportId, actor.id, trimmedReason],
      );
    }

    return result;
  });
}

export async function reactivateAccountByReviewer(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  targetAccountId: string,
  input: { reason: string; reportId?: string },
) {
  const trimmedReason = input.reason.trim();
  if (!trimmedReason) {
    throw new EnforcementError("Provide a reason for reactivating this account.", 400, "reason_required");
  }

  return inTransaction(pool, async (client) => {
    const actor = await assertReviewerOrAdmin(client, actorAccountId);
    const targetRes = await client.query<LockedAccountRow>(
      `select id, public_code, role, account_status, gender, profile_status,
              adult_confirmed_at, reactivated_at
       from accounts
       where id = $1
       for update`,
      [targetAccountId],
    );
    const target = targetRes.rows[0];
    if (!target) throw new EnforcementError("Account not found.", 404, "account_not_found");
    if (target.account_status === "active") {
      throw new EnforcementError("This account is already active.", 409, "account_already_active");
    }

    await client.query(
      `update accounts
       set account_status = 'active',
           reactivated_at = now()
       where id = $1`,
      [target.id],
    );

    await client.query(
      `update access_review_requests
       set status = 'reviewed', reviewed_at = now()
       where account_id = $1 and status = 'pending'`,
      [target.id],
    );

    // Restore ONLY still-open listings hidden solely by the account stop.
    // Reviewer-hidden listings (hidden_reason = 'reviewer_hide') remain hidden.
    const restored = await client.query<{ id: string }>(
      `update listing_registry l
       set status = 'published',
           hidden_reason = null,
           hidden_at = null,
           updated_at = now()
       where l.owner_account_id = $1
         and l.status = 'hidden'
         and l.hidden_reason = 'account_stop'
         and (
           exists (
             select 1 from seat_offers s
             where s.listing_id = l.id
               and ((l.event_date + s.start_time) at time zone l.time_zone) > now()
           )
           or exists (
             select 1 from meal_offers m
             where m.listing_id = l.id
               and ((l.event_date + m.pickup_start) at time zone l.time_zone) > now()
           )
           or exists (
             select 1 from rahman_tables r
             where r.listing_id = l.id
               and ((l.event_date + r.serving_end) at time zone l.time_zone) > now()
           )
         )
       returning l.id`,
      [target.id],
    );
    const restoredListingIds = restored.rows.map((r) => r.id);

    if (input.reportId) {
      await client.query(
        `update reports
         set status = 'actioned',
             resolved_by_account_id = $2,
             resolved_at = now(),
             resolution_note = $3
         where id = $1 and status = 'open'`,
        [input.reportId, actor.id, trimmedReason],
      );
    }

    const auditLogId = await appendAuditLogInTx(client, {
      actorType: actor.role === "admin" ? "admin" : "reviewer",
      actorAccountId: actor.id,
      action: "account_reactivated",
      targetType: "account",
      targetId: target.id,
      reportId: input.reportId ?? null,
      reason: trimmedReason,
      priorState: { accountStatus: "stopped" },
      resultingState: { accountStatus: "active", restoredListingIds },
    });

    return {
      accountId: target.id,
      accountStatus: "active" as const,
      restoredListingIds,
      auditLogId,
    };
  });
}

export async function listAuditLogsForReviewer(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  limit = 100,
) {
  return inTransaction(pool, async (client) => {
    await assertReviewerOrAdmin(client, actorAccountId);
    const safeLimit = Math.min(Math.max(1, limit), 200);
    const result = await client.query<{
      id: string;
      actor_type: "system" | "reviewer" | "admin";
      actor_public_code: string | null;
      action: string;
      target_type: string;
      target_id: string;
      report_id: string | null;
      reason: string;
      prior_state: Record<string, unknown>;
      resulting_state: Record<string, unknown>;
      evidence: Record<string, unknown>;
      created_at: Date;
    }>(
      `select l.id, l.actor_type, a.public_code as actor_public_code,
              l.action, l.target_type, l.target_id, l.report_id, l.reason,
              l.prior_state, l.resulting_state, l.evidence, l.created_at
       from enforcement_audit_logs l
       left join accounts a on a.id = l.actor_account_id
       order by l.created_at desc, l.id desc
       limit $1`,
      [safeLimit],
    );

    return result.rows.map((row) => ({
      id: row.id,
      actorType: row.actor_type,
      actorPublicCode: row.actor_public_code,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      reportId: row.report_id,
      reason: row.reason,
      priorState: row.prior_state,
      resultingState: row.resulting_state,
      evidence: row.evidence,
      createdAt: row.created_at.toISOString(),
    }));
  });
}

export async function listAccountsForAdmin(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
) {
  return inTransaction(pool, async (client) => {
    await assertAdmin(client, actorAccountId);
    const result = await client.query<{
      id: string;
      public_code: string;
      role: AccountRole;
      account_status: "active" | "stopped";
      score: number | null;
      review_count: number;
      has_pending_access_review: boolean;
      created_at: Date;
    }>(
      `select a.id, a.public_code, a.role, a.account_status,
              (select round(avg(rt.score)::numeric, 2)::float8
               from ratings rt where rt.rated_account_id = a.id) as score,
              (select count(*)::int
               from ratings rt where rt.rated_account_id = a.id) as review_count,
              exists (
                select 1 from access_review_requests arr
                where arr.account_id = a.id and arr.status = 'pending'
              ) as has_pending_access_review,
              a.created_at
       from accounts a
       order by case a.role when 'admin' then 0 when 'reviewer' then 1 else 2 end,
                a.created_at desc
       limit 200`,
    );

    return result.rows.map((row) => ({
      id: row.id,
      publicCode: row.public_code,
      role: row.role,
      accountStatus: row.account_status,
      score: row.score === null ? null : Number(row.score),
      reviewCount: row.review_count,
      hasPendingAccessReview: row.has_pending_access_review,
      createdAt: row.created_at.toISOString(),
    }));
  });
}

export async function setReviewerRoleByAdmin(
  pool: Pick<Pool, "connect">,
  actorAccountId: string,
  targetAccountId: string,
  input: { grant: boolean; reason: string },
) {
  const trimmedReason = input.reason.trim();
  if (!trimmedReason) {
    throw new EnforcementError("Provide a reason for changing reviewer access.", 400, "reason_required");
  }
  if (actorAccountId === targetAccountId) {
    throw new EnforcementError("You cannot modify your own role.", 400, "cannot_modify_self");
  }

  return inTransaction(pool, async (client) => {
    const actor = await assertAdmin(client, actorAccountId);
    const targetRes = await client.query<LockedAccountRow>(
      `select id, public_code, role, account_status, gender, profile_status,
              adult_confirmed_at, reactivated_at
       from accounts where id = $1 for update`,
      [targetAccountId],
    );
    const target = targetRes.rows[0];
    if (!target) throw new EnforcementError("Account not found.", 404, "account_not_found");
    if (target.role === "admin") {
      throw new EnforcementError("Admin role cannot be changed here.", 409, "cannot_modify_admin");
    }

    const nextRole: AccountRole = input.grant ? "reviewer" : "participant";
    if (target.role === nextRole) {
      return {
        accountId: target.id,
        role: nextRole,
        auditLogId: null,
      };
    }

    await client.query(
      `update accounts set role = $2 where id = $1`,
      [target.id, nextRole],
    );

    const auditLogId = await appendAuditLogInTx(client, {
      actorType: "admin",
      actorAccountId: actor.id,
      action: input.grant ? "reviewer_role_granted" : "reviewer_role_revoked",
      targetType: "account",
      targetId: target.id,
      reason: trimmedReason,
      priorState: { role: target.role },
      resultingState: { role: nextRole },
    });

    return {
      accountId: target.id,
      role: nextRole,
      auditLogId,
    };
  });
}
