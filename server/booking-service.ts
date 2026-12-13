import type { Pool, PoolClient } from "pg";
import { ListingError } from "./listing-service";
import { ensureReservationChatInTx, insertNotificationInTx } from "./chat-service";

export type BookingAction =
  | "accept"
  | "decline"
  | "withdraw"
  | "counteroffer"
  | "accept-counteroffer"
  | "decline-counteroffer"
  | "cancel";

export class BookingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

export interface RequestBookingInput {
  quantity: number;
  groupAdults: number;
  groupChildren: number;
  note: string;
  volunteerRoleId?: string;
  confirmVolunteerRole?: boolean;
}

interface LockedAccount {
  id: string;
  public_code: string;
  account_status: string;
  gender: string | null;
  profile_status: string | null;
  adult_confirmed_at: Date | null;
}

interface LockedListing {
  id: string;
  type: "seat" | "meal" | "rahman";
  status: string;
  owner_account_id: string;
  event_date: string;
  time_zone: string;
  start_time: string;
  end_time: string;
  capacity: number;
}

interface BookingRow {
  id: string;
  listing_id: string;
  volunteer_role_id: string | null;
  requester_account_id: string;
  status: string;
  requested_quantity: number;
  held_quantity: number;
  counteroffer_quantity: number | null;
  expires_at: Date;
  cutoff_at: Date;
  start_at: Date;
  rating_eligible_at: Date;
}

interface LockedVolunteerRole {
  id: string;
  listing_id: string;
  title: string;
  shift_start: string;
  shift_end: string;
  slot_capacity: number;
  status: string;
}

type Db = Pick<Pool, "connect">;

async function inTransaction<T>(
  pool: Db,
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

async function lockAccount(client: PoolClient, accountId: string): Promise<LockedAccount> {
  const result = await client.query<LockedAccount>(
    `select id, public_code, account_status, gender, profile_status, adult_confirmed_at
     from accounts where id = $1 for update`,
    [accountId],
  );
  const account = result.rows[0];
  if (!account) throw new BookingError("Account not found.", 404, "account_not_found");
  return account;
}

function assertEligible(account: LockedAccount): void {
  if (account.account_status !== "active") {
    throw new BookingError("Your account is paused.", 403, "account_stopped");
  }
  if (!account.adult_confirmed_at || !account.gender || !account.profile_status) {
    throw new BookingError(
      "Complete your participant profile before booking.",
      403,
      "profile_incomplete",
    );
  }
}

async function lockAccountsInOrder(client: PoolClient, ids: string[]): Promise<LockedAccount[]> {
  const sortedIds = [...new Set(ids)].sort();
  const result = await client.query<LockedAccount>(
    `select id, public_code, account_status, gender, profile_status, adult_confirmed_at
     from accounts where id = any($1::uuid[]) order by id for update`,
    [sortedIds],
  );
  if (result.rows.length !== sortedIds.length) {
    throw new BookingError("Account not found.", 404, "account_not_found");
  }
  return result.rows;
}

async function lockListing(client: PoolClient, listingId: string): Promise<LockedListing> {
  const result = await client.query<LockedListing>(
    `select l.id, l.type, l.status, l.owner_account_id, l.event_date, l.time_zone,
            coalesce(s.start_time, m.pickup_start, r.serving_start) as start_time,
            coalesce(s.end_time, m.pickup_end, r.serving_end) as end_time,
            coalesce(s.capacity, m.capacity, r.expected_walk_in_count) as capacity
     from listing_registry l
     left join seat_offers s on s.listing_id = l.id
     left join meal_offers m on m.listing_id = l.id
     left join rahman_tables r on r.listing_id = l.id
     where l.id = $1
     for update of l`,
    [listingId],
  );
  const listing = result.rows[0];
  if (!listing) throw new ListingError("Offer not found.", 404, "listing_not_found");
  return listing;
}

async function eventTimes(
  client: PoolClient,
  listing: LockedListing,
): Promise<{ startAt: Date; cutoffAt: Date; ratingEligibleAt: Date }> {
  const result = await client.query<{
    start_at: Date;
    cutoff_at: Date;
    rating_eligible_at: Date;
  }>(
    `select (($1::date + $2::time) at time zone $3) as start_at,
            (($1::date + $2::time) at time zone $3) as cutoff_at,
            (($1::date + $4::time) at time zone $3) as rating_eligible_at`,
    [listing.event_date, listing.start_time, listing.time_zone, listing.end_time],
  );
  const times = result.rows[0];
  if (!times) throw new Error("Could not resolve event-local schedule.");
  return {
    startAt: times.start_at,
    cutoffAt: times.cutoff_at,
    ratingEligibleAt: times.rating_eligible_at,
  };
}

async function expireDueForListing(client: PoolClient, listingId: string): Promise<void> {
  await client.query(
    `update bookings
     set status = 'expired', held_quantity = 0, updated_at = now()
     where listing_id = $1
       and status in ('pending', 'counteroffered')
       and (expires_at <= now() or cutoff_at <= now())`,
    [listingId],
  );
}

export async function createBooking(
  pool: Db,
  requesterAccountId: string,
  listingId: string,
  input: RequestBookingInput,
): Promise<{ id: string; status: string; expiresAt: Date; heldQuantity: number }> {
  return inTransaction(pool, async (client) => {
    const requester = await lockAccount(client, requesterAccountId);
    assertEligible(requester);
    const listing = await lockListing(client, listingId);
    if (listing.owner_account_id === requesterAccountId) {
      throw new BookingError("You cannot book your own offer.", 409, "own_listing");
    }
    if (listing.status !== "published") {
      throw new BookingError("This offer is no longer available.", 409, "listing_not_bookable");
    }

    let volunteerRole: LockedVolunteerRole | null = null;
    if (listing.type === "rahman") {
      if (!input.volunteerRoleId) {
        throw new BookingError(
          "Select a volunteer role on this Rahman table to apply.",
          409,
          "volunteer_role_required",
        );
      }
      if (input.quantity !== 1) {
        throw new BookingError(
          "Volunteer applications always hold one slot.",
          400,
          "invalid_volunteer_quantity",
        );
      }
      if (input.confirmVolunteerRole !== true) {
        throw new BookingError(
          "Confirm the selected volunteer role and shift before applying.",
          400,
          "volunteer_confirmation_required",
        );
      }
      const roleResult = await client.query<LockedVolunteerRole>(
        `select id, listing_id, title,
                shift_start::text as shift_start,
                shift_end::text as shift_end,
                slot_capacity, status
         from volunteer_roles
         where id = $1 and listing_id = $2
         for update`,
        [input.volunteerRoleId, listingId],
      );
      volunteerRole = roleResult.rows[0] ?? null;
      if (!volunteerRole) {
        throw new BookingError(
          "This volunteer role does not belong to this Rahman table.",
          404,
          "volunteer_role_not_found",
        );
      }
      if (volunteerRole.status !== "open") {
        throw new BookingError(
          "This volunteer role is closed.",
          409,
          "volunteer_role_closed",
        );
      }
    } else if (input.volunteerRoleId) {
      throw new BookingError(
        "Volunteer roles only apply to Rahman tables.",
        400,
        "invalid_volunteer_role",
      );
    }

    const scheduleTarget: LockedListing = volunteerRole
      ? {
          ...listing,
          start_time: volunteerRole.shift_start,
          end_time: volunteerRole.shift_end,
          capacity: volunteerRole.slot_capacity,
        }
      : listing;

    const times = await eventTimes(client, scheduleTarget);
    if (times.cutoffAt <= new Date()) {
      throw new BookingError(
        volunteerRole
          ? "The shift start time has passed for this volunteer role."
          : "The booking window has closed.",
        409,
        "booking_cutoff",
      );
    }

    await expireDueForListing(client, listingId);
    await client.query(
      `update bookings
       set status = 'expired', held_quantity = 0, updated_at = now()
       where requester_account_id = $1
         and status in ('pending', 'counteroffered')
         and (expires_at <= now() or cutoff_at <= now())`,
      [requesterAccountId],
    );
    const existing = await client.query<{ id: string }>(
      `select id from bookings
       where requester_account_id = $1 and listing_id = $2
         and status in ('pending', 'counteroffered', 'confirmed')
       limit 1`,
      [requesterAccountId, listingId],
    );
    if (existing.rows[0]) {
      throw new BookingError(
        volunteerRole
          ? "Withdraw your pending application or cancel your confirmed booking on this table before applying for another role."
          : "You already have a live request or booking for this offer.",
        409,
        "booking_already_exists",
      );
    }
    const pending = await client.query<{ count: number }>(
      `select count(*)::int as count
       from bookings
       where requester_account_id = $1
         and status in ('pending', 'counteroffered')
         and expires_at > now() and cutoff_at > now()`,
      [requesterAccountId],
    );
    if ((pending.rows[0]?.count ?? 0) >= 3) {
      throw new BookingError(
        "You already have three pending requests. Resolve one before requesting again.",
        409,
        "pending_request_limit",
      );
    }
    const committed = volunteerRole
      ? await client.query<{ quantity: number }>(
          `select coalesce(sum(held_quantity), 0)::int as quantity
           from bookings
           where volunteer_role_id = $1 and (
             (status in ('pending', 'counteroffered')
               and expires_at > now() and cutoff_at > now())
             or status = 'confirmed'
           )`,
          [volunteerRole.id],
        )
      : await client.query<{ quantity: number }>(
          `select coalesce(sum(held_quantity), 0)::int as quantity
           from bookings
           where listing_id = $1 and (
             (status in ('pending', 'counteroffered')
               and expires_at > now() and cutoff_at > now())
             or status = 'confirmed'
           )`,
          [listingId],
        );
    const available = Math.max(0, scheduleTarget.capacity - (committed.rows[0]?.quantity ?? 0));
    const requestedQuantity = volunteerRole ? 1 : input.quantity;
    if (requestedQuantity > available) {
      throw new BookingError(
        volunteerRole
          ? "This volunteer role is full."
          : `Only ${available} ${listing.type === "seat" ? "seats" : "portions"} remain.`,
        409,
        "insufficient_capacity",
      );
    }
    const inserted = await client.query<{
      id: string;
      status: string;
      expires_at: Date;
      held_quantity: number;
    }>(
      `insert into bookings
         (listing_id, volunteer_role_id, requester_account_id, requested_quantity, held_quantity,
          group_adults, group_children, request_note, expires_at, cutoff_at,
          start_at, rating_eligible_at)
       values ($1, $2, $3, $4, $4, $5, $6, $7,
               least(now() + interval '2 hours', $8::timestamptz),
               $9, $10, $11)
       returning id, status, expires_at, held_quantity`,
      [
        listingId,
        volunteerRole?.id ?? null,
        requesterAccountId,
        requestedQuantity,
        volunteerRole ? 1 : input.groupAdults,
        volunteerRole ? 0 : input.groupChildren,
        input.note,
        times.cutoffAt,
        times.cutoffAt,
        times.startAt,
        times.ratingEligibleAt,
      ],
    );
    const booking = inserted.rows[0];
    if (!booking) throw new Error("Booking insert returned no row.");
    await insertNotificationInTx(client, {
      recipientAccountId: listing.owner_account_id,
      eventKey: `booking_requested:${booking.id}`,
      category: "request",
      eventType: "booking_requested",
      bookingId: booking.id,
      actorPublicCode: requester.public_code,
    });
    return {
      id: booking.id,
      status: booking.status,
      expiresAt: booking.expires_at,
      heldQuantity: booking.held_quantity,
    };
  });
}

export async function transitionBooking(
  pool: Db,
  actorAccountId: string,
  bookingId: string,
  action: BookingAction,
  counterofferQuantity?: number,
): Promise<{ id: string; status: string; heldQuantity: number; lateCancelled?: boolean }> {
  return inTransaction(pool, async (client) => {
    const preflight = await client.query<{
      listing_id: string;
      requester_account_id: string;
      owner_account_id: string;
    }>(
      `select b.listing_id, b.requester_account_id, l.owner_account_id
       from bookings b join listing_registry l on l.id = b.listing_id
       where b.id = $1`,
      [bookingId],
    );
    const refs = preflight.rows[0];
    if (!refs) throw new BookingError("Booking not found.", 404, "booking_not_found");
    if (actorAccountId !== refs.requester_account_id && actorAccountId !== refs.owner_account_id) {
      throw new BookingError("You cannot manage this booking.", 403, "not_booking_participant");
    }

    const accounts = await lockAccountsInOrder(client, [
      actorAccountId,
      refs.requester_account_id,
      refs.owner_account_id,
    ]);
    const actor = accounts.find((account) => account.id === actorAccountId);
    if (!actor) throw new BookingError("Account not found.", 404, "account_not_found");
    assertEligible(actor);

    const listing = await lockListing(client, refs.listing_id);
    const bookingResult = await client.query<BookingRow>(
      "select * from bookings where id = $1 for update",
      [bookingId],
    );
    const booking = bookingResult.rows[0];
    if (!booking) throw new BookingError("Booking not found.", 404, "booking_not_found");
    const isHost = actorAccountId === listing.owner_account_id;
    const hostAccount = accounts.find((account) => account.id === listing.owner_account_id);
    const requesterAccount = accounts.find((account) => account.id === booking.requester_account_id);
    const now = new Date();
    if (
      ["pending", "counteroffered"].includes(booking.status) &&
      (booking.expires_at <= now || booking.cutoff_at <= now)
    ) {
      await client.query(
        `update bookings set status = 'expired', held_quantity = 0, updated_at = now()
         where id = $1`,
        [bookingId],
      );
      await insertNotificationInTx(client, {
        recipientAccountId: booking.requester_account_id,
        eventKey: `booking_expired:${bookingId}`,
        category: "request",
        eventType: "booking_expired",
        bookingId,
        actorPublicCode: hostAccount?.public_code ?? null,
      });
      await insertNotificationInTx(client, {
        recipientAccountId: listing.owner_account_id,
        eventKey: `booking_expired:${bookingId}`,
        category: "request",
        eventType: "booking_expired",
        bookingId,
        actorPublicCode: requesterAccount?.public_code ?? null,
      });
      return { id: bookingId, status: "expired", heldQuantity: 0 };
    }

    if (action === "counteroffer") {
      if (booking.volunteer_role_id) {
        throw new BookingError(
          "Volunteer applications hold one slot and cannot be counteroffered.",
          400,
          "invalid_counteroffer",
        );
      }
      if (!isHost || booking.status !== "pending") {
        throw new BookingError("Only the host can counteroffer a pending request.", 409, "invalid_booking_action");
      }
      if (
        counterofferQuantity === undefined ||
        counterofferQuantity < 1 ||
        counterofferQuantity >= booking.held_quantity
      ) {
        throw new BookingError("A counteroffer must be smaller than the requested quantity.", 400, "invalid_counteroffer");
      }
      const updated = await client.query(
        `update bookings
         set status = 'counteroffered', held_quantity = $2,
             counteroffer_quantity = $2, updated_at = now()
         where id = $1`,
        [bookingId, counterofferQuantity],
      );
      void updated;
      await insertNotificationInTx(client, {
        recipientAccountId: booking.requester_account_id,
        eventKey: `booking_counteroffered:${bookingId}`,
        category: "request",
        eventType: "booking_counteroffered",
        bookingId,
        actorPublicCode: actor.public_code,
      });
      return { id: bookingId, status: "counteroffered", heldQuantity: counterofferQuantity };
    }

    if (action === "accept" || action === "accept-counteroffer") {
      const expectedState = action === "accept" ? "pending" : "counteroffered";
      const authorizedActor = action === "accept" ? isHost : !isHost;
      if (!authorizedActor || booking.status !== expectedState) {
        throw new BookingError("This request cannot be accepted in its current state.", 409, "invalid_booking_action");
      }
      await client.query(
        `update bookings
         set status = 'confirmed', confirmed_at = now(), updated_at = now()
         where id = $1`,
        [bookingId],
      );
      const chatId = await ensureReservationChatInTx(client, {
        bookingId,
        hostAccountId: listing.owner_account_id,
        guestAccountId: booking.requester_account_id,
      });
      await client.query(
        `insert into booking_events (booking_id, event_type, actor_account_id, payload)
         values ($1, 'booking_confirmed', $2,
                 jsonb_build_object(
                   'listing_id', $3::text,
                   'requester_account_id', $4::text,
                   'owner_account_id', $5::text,
                   'quantity', $6::integer,
                   'chat_id', $7::text
                 ))
         on conflict (booking_id, event_type) do nothing`,
        [
          bookingId,
          actorAccountId,
          listing.id,
          booking.requester_account_id,
          listing.owner_account_id,
          booking.held_quantity,
          chatId,
        ],
      );
      await insertNotificationInTx(client, {
        recipientAccountId:
          action === "accept" ? booking.requester_account_id : listing.owner_account_id,
        eventKey: `booking_confirmed:${bookingId}`,
        category: "request",
        eventType: action === "accept" ? "booking_approved" : "counteroffer_accepted",
        bookingId,
        chatId,
        actorPublicCode: actor.public_code,
      });
      return {
        id: bookingId,
        status: "confirmed",
        heldQuantity: booking.held_quantity,
      };
    }

    if (action === "decline" || action === "decline-counteroffer") {
      const expectedState = action === "decline-counteroffer" ? "counteroffered" : booking.status;
      if (
        (action === "decline" && (!isHost || !["pending", "counteroffered"].includes(booking.status))) ||
        (action === "decline-counteroffer" && (isHost || expectedState !== "counteroffered"))
      ) {
        throw new BookingError("This request cannot be declined in its current state.", 409, "invalid_booking_action");
      }
      await client.query(
        `update bookings set status = 'declined', held_quantity = 0,
             counteroffer_quantity = null, updated_at = now()
         where id = $1`,
        [bookingId],
      );
      await insertNotificationInTx(client, {
        recipientAccountId:
          action === "decline" ? booking.requester_account_id : listing.owner_account_id,
        eventKey: `booking_declined:${bookingId}`,
        category: "request",
        eventType: action === "decline" ? "booking_declined" : "counteroffer_declined",
        bookingId,
        actorPublicCode: actor.public_code,
      });
      return { id: bookingId, status: "declined", heldQuantity: 0 };
    }

    if (action === "withdraw") {
      if (isHost || !["pending", "counteroffered"].includes(booking.status)) {
        throw new BookingError("Only the requester can withdraw a live request.", 409, "invalid_booking_action");
      }
      await client.query(
        `update bookings set status = 'withdrawn', held_quantity = 0,
             counteroffer_quantity = null, updated_at = now()
         where id = $1`,
        [bookingId],
      );
      await insertNotificationInTx(client, {
        recipientAccountId: listing.owner_account_id,
        eventKey: `booking_withdrawn:${bookingId}`,
        category: "request",
        eventType: "booking_withdrawn",
        bookingId,
        actorPublicCode: actor.public_code,
      });
      return { id: bookingId, status: "withdrawn", heldQuantity: 0 };
    }

    if (action === "cancel") {
      if (booking.status !== "confirmed") {
        throw new BookingError("Only a confirmed booking can be canceled.", 409, "invalid_booking_action");
      }
      if (now >= booking.rating_eligible_at) {
        throw new BookingError("This booking can no longer be canceled.", 409, "rating_eligible");
      }
      const lateCancelled = now >= new Date(booking.start_at.getTime() - 3 * 60 * 60 * 1000) &&
        now < booking.start_at;
      await client.query(
        `update bookings
         set status = 'cancelled', held_quantity = 0, cancelled_at = now(),
             cancelled_by_account_id = $2, late_cancelled = $3, updated_at = now()
         where id = $1`,
        [bookingId, actorAccountId, lateCancelled],
      );
      await client.query(
        `insert into booking_events (booking_id, event_type, actor_account_id, payload)
         values ($1, 'booking_cancelled', $2, jsonb_build_object('late', $3::boolean))
         on conflict (booking_id, event_type) do nothing`,
        [bookingId, actorAccountId, lateCancelled],
      );
      const chatRes = await client.query<{ id: string }>(
        `select id from reservation_chats where booking_id = $1`,
        [bookingId],
      );
      await insertNotificationInTx(client, {
        recipientAccountId: isHost ? booking.requester_account_id : listing.owner_account_id,
        eventKey: `booking_cancelled:${bookingId}`,
        category: "request",
        eventType: "booking_cancelled",
        bookingId,
        chatId: chatRes.rows[0]?.id ?? null,
        actorPublicCode: actor.public_code,
      });
      return { id: bookingId, status: "cancelled", heldQuantity: 0, lateCancelled };
    }

    throw new BookingError("Unknown booking action.", 400, "unknown_action");
  });
}
