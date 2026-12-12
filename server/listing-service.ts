import type { Pool, PoolClient } from "pg";

export type ListingKind = "seat" | "meal";

export class ListingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "ListingError";
  }
}

export interface ListingBaseInput {
  areaPlaceId: string;
  areaName: string;
  city: string;
  countryCode: string;
  eventDate: string;
  timeZone: string;
  startTime: string;
  endTime: string;
}

export interface SeatOfferInput extends ListingBaseInput {
  capacity: number;
  audience: "everyone" | "families" | "women" | "men";
  householdDetails: string;
  description: string;
}

export interface MealOfferInput extends ListingBaseInput {
  capacity: number;
  foodDetails: string;
  dietaryDetails: string;
  allergens: string;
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

function validateTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format();
  } catch {
    throw new ListingError("Choose a valid event time zone.", 400, "invalid_time_zone");
  }
}

async function readStartAndEnd(
  client: PoolClient,
  input: ListingBaseInput,
): Promise<{ startAt: Date; endAt: Date }> {
  validateTimeZone(input.timeZone);
  const result = await client.query<{ start_at: Date; end_at: Date }>(
    `select (($1::date + $2::time) at time zone $3) as start_at,
            (($1::date + $4::time) at time zone $3) as end_at`,
    [input.eventDate, input.startTime, input.timeZone, input.endTime],
  );
  const row = result.rows[0];
  if (!row || row.start_at <= new Date()) {
    throw new ListingError("The offer schedule must be in the future.", 400, "schedule_in_past");
  }
  if (row.end_at <= row.start_at) {
    throw new ListingError("The end time must be after the start time.", 400, "invalid_schedule");
  }
  return { startAt: row.start_at, endAt: row.end_at };
}

async function assertEligibleOwner(
  client: PoolClient,
  accountId: string,
): Promise<{ gender: string }> {
  const result = await client.query<{
    gender: string | null;
    account_status: string;
    adult_confirmed_at: Date | null;
    profile_status: string | null;
  }>(
    `select gender, account_status, adult_confirmed_at, profile_status
     from accounts where id = $1 for update`,
    [accountId],
  );
  const account = result.rows[0];
  if (!account) throw new ListingError("Account not found.", 404, "account_not_found");
  if (account.account_status !== "active") {
    throw new ListingError("Your account is paused.", 403, "account_stopped");
  }
  if (!account.adult_confirmed_at || !account.gender || !account.profile_status) {
    throw new ListingError("Complete your participant profile before publishing.", 403, "profile_incomplete");
  }
  return { gender: account.gender };
}

export async function createSeatOffer(
  pool: Db,
  ownerAccountId: string,
  input: SeatOfferInput,
): Promise<{ id: string }> {
  return inTransaction(pool, async (client) => {
    const owner = await assertEligibleOwner(client, ownerAccountId);
    await readStartAndEnd(client, input);
    const listing = await client.query<{ id: string }>(
      `insert into listing_registry
         (owner_account_id, type, area_place_id, area_name, city, country_code,
          event_date, time_zone)
       values ($1, 'seat', $2, $3, $4, $5, $6, $7)
       returning id`,
      [
        ownerAccountId,
        input.areaPlaceId,
        input.areaName,
        input.city,
        input.countryCode.toUpperCase(),
        input.eventDate,
        input.timeZone,
      ],
    );
    const id = listing.rows[0]?.id;
    if (!id) throw new Error("Seat offer insert returned no ID.");
    await client.query(
      `insert into seat_offers
         (listing_id, capacity, start_time, end_time, audience, host_gender,
          household_details, description)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        input.capacity,
        input.startTime,
        input.endTime,
        input.audience,
        owner.gender,
        input.householdDetails,
        input.description,
      ],
    );
    return { id };
  });
}

export async function createMealOffer(
  pool: Db,
  ownerAccountId: string,
  input: MealOfferInput,
): Promise<{ id: string }> {
  return inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    await readStartAndEnd(client, input);
    const listing = await client.query<{ id: string }>(
      `insert into listing_registry
         (owner_account_id, type, area_place_id, area_name, city, country_code,
          event_date, time_zone)
       values ($1, 'meal', $2, $3, $4, $5, $6, $7)
       returning id`,
      [
        ownerAccountId,
        input.areaPlaceId,
        input.areaName,
        input.city,
        input.countryCode.toUpperCase(),
        input.eventDate,
        input.timeZone,
      ],
    );
    const id = listing.rows[0]?.id;
    if (!id) throw new Error("Meal offer insert returned no ID.");
    await client.query(
      `insert into meal_offers
         (listing_id, capacity, pickup_start, pickup_end, food_details,
          dietary_details, allergens)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        id,
        input.capacity,
        input.startTime,
        input.endTime,
        input.foodDetails,
        input.dietaryDetails,
        input.allergens,
      ],
    );
    return { id };
  });
}

const listingProjection = `
  select l.id, l.type, l.status, l.area_place_id, l.area_name, l.city,
         l.country_code, l.event_date, l.time_zone,
         ((l.event_date + coalesce(s.start_time, m.pickup_start)) at time zone l.time_zone) as start_at,
         ((l.event_date + coalesce(s.end_time, m.pickup_end)) at time zone l.time_zone) as end_at,
         coalesce(s.capacity, m.capacity) as published_capacity,
         greatest(0, coalesce(s.capacity, m.capacity) - coalesce((
           select sum(b.held_quantity)::int
           from bookings b
           where b.listing_id = l.id
             and (
               (b.status in ('pending', 'counteroffered')
                 and b.expires_at > now() and b.cutoff_at > now())
               or b.status = 'confirmed'
             )
         ), 0)) as available_quantity,
         owner.public_code as host_public_code,
         null::numeric as host_score,
         0::integer as host_review_count,
         s.audience, s.host_gender, s.household_details, s.description,
         m.food_details, m.dietary_details, m.allergens
  from listing_registry l
  join accounts owner on owner.id = l.owner_account_id
  left join seat_offers s on s.listing_id = l.id
  left join meal_offers m on m.listing_id = l.id
`;

export async function browseListings(pool: Pick<Pool, "query">) {
  const result = await pool.query(
    `${listingProjection}
     where l.status = 'published'
       and owner.account_status = 'active'
       and ((l.event_date + coalesce(s.start_time, m.pickup_start)) at time zone l.time_zone) > now()
     order by l.event_date, start_at, l.created_at desc`,
  );
  return result.rows;
}

export async function getOwnerListings(pool: Pick<Pool, "query">, ownerAccountId: string) {
  const result = await pool.query(
    `${listingProjection}
     where l.owner_account_id = $1
     order by l.created_at desc`,
    [ownerAccountId],
  );
  return result.rows;
}

export interface ListingEditInput {
  capacity?: number;
  audience?: SeatOfferInput["audience"];
  householdDetails?: string;
  description?: string;
  foodDetails?: string;
  dietaryDetails?: string;
  allergens?: string;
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

export async function updateListing(
  pool: Db,
  ownerAccountId: string,
  listingId: string,
  input: ListingEditInput,
): Promise<void> {
  await inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    const listingResult = await client.query<{ type: ListingKind; status: string }>(
      `select type, status from listing_registry
       where id = $1 and owner_account_id = $2 for update`,
      [listingId, ownerAccountId],
    );
    const listing = listingResult.rows[0];
    if (!listing) throw new ListingError("Offer not found.", 404, "listing_not_found");
    if (listing.status !== "published") {
      throw new ListingError("Only published offers can be edited.", 409, "listing_not_editable");
    }
    if (
      input.capacity !== undefined &&
      ((listing.type === "seat" && input.capacity > 30) ||
        (listing.type === "meal" && input.capacity > 100))
    ) {
      throw new ListingError("The submitted capacity exceeds the offer limit.", 400, "invalid_capacity");
    }
    await expireDueForListing(client, listingId);
    const capacityResult = await client.query<{ committed: number }>(
      `select coalesce(sum(held_quantity), 0)::int as committed
       from bookings
       where listing_id = $1 and (
         (status in ('pending', 'counteroffered')
           and expires_at > now() and cutoff_at > now())
         or status = 'confirmed'
       )`,
      [listingId],
    );
    const committed = capacityResult.rows[0]?.committed ?? 0;
    if (input.capacity !== undefined && input.capacity < committed) {
      throw new ListingError(
        `Capacity cannot be reduced below ${committed} active commitments.`,
        409,
        "capacity_below_commitments",
      );
    }
    if (listing.type === "seat") {
      await client.query(
        `update seat_offers
         set capacity = coalesce($2, capacity),
             audience = coalesce($3, audience),
             household_details = coalesce($4, household_details),
             description = coalesce($5, description)
         where listing_id = $1`,
        [
          listingId,
          input.capacity ?? null,
          input.audience ?? null,
          input.householdDetails ?? null,
          input.description ?? null,
        ],
      );
    } else {
      await client.query(
        `update meal_offers
         set capacity = coalesce($2, capacity),
             food_details = coalesce($3, food_details),
             dietary_details = coalesce($4, dietary_details),
             allergens = coalesce($5, allergens)
         where listing_id = $1`,
        [
          listingId,
          input.capacity ?? null,
          input.foodDetails ?? null,
          input.dietaryDetails ?? null,
          input.allergens ?? null,
        ],
      );
    }
    await client.query(
      "update listing_registry set updated_at = now() where id = $1",
      [listingId],
    );
  });
}

export async function cancelListing(
  pool: Db,
  ownerAccountId: string,
  listingId: string,
): Promise<void> {
  await inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    const result = await client.query(
      `update listing_registry
       set status = 'cancelled', cancelled_at = now(), updated_at = now()
       where id = $1 and owner_account_id = $2 and status = 'published'
       returning id`,
      [listingId, ownerAccountId],
    );
    if (!result.rows[0]) throw new ListingError("Published offer not found.", 404, "listing_not_found");
    await client.query(
      `with cancelled as (
         update bookings
         set status = 'cancelled', held_quantity = 0, cancelled_at = now(),
             cancelled_by_account_id = $2,
             late_cancelled = status = 'confirmed'
               and now() >= start_at - interval '3 hours'
               and now() < start_at,
             updated_at = now()
         where listing_id = $1 and status in ('pending', 'counteroffered', 'confirmed')
         returning id, late_cancelled
       )
       insert into booking_events (booking_id, event_type, actor_account_id, payload)
       select id, 'booking_cancelled', $2,
              jsonb_build_object('listing_cancelled', true, 'late', late_cancelled)
       from cancelled
       on conflict (booking_id, event_type) do nothing`,
      [listingId, ownerAccountId],
    );
  });
}

export async function getRequesterBookings(
  pool: Pick<Pool, "query">,
  requesterAccountId: string,
) {
  const result = await pool.query(
    `select b.id,
            case when b.status in ('pending', 'counteroffered')
                      and (b.expires_at <= now() or b.cutoff_at <= now())
                 then 'expired' else b.status end as status,
            b.requested_quantity,
            case when b.status in ('pending', 'counteroffered')
                      and (b.expires_at <= now() or b.cutoff_at <= now())
                 then 0 else b.held_quantity end as held_quantity,
            b.counteroffer_quantity, b.group_adults, b.group_children, b.request_note,
            b.requested_at, b.expires_at, b.cutoff_at, b.start_at, b.rating_eligible_at,
            b.late_cancelled, l.id as listing_id, l.type, l.status as listing_status,
            l.area_name, l.city, l.country_code, l.event_date, l.time_zone
     from bookings b join listing_registry l on l.id = b.listing_id
     where b.requester_account_id = $1
     order by b.requested_at desc`,
    [requesterAccountId],
  );
  return result.rows;
}

export async function getHostInbox(
  pool: Pick<Pool, "query">,
  ownerAccountId: string,
) {
  const result = await pool.query(
    `select b.id,
            case when b.status in ('pending', 'counteroffered')
                      and (b.expires_at <= now() or b.cutoff_at <= now())
                 then 'expired' else b.status end as status,
            b.requested_quantity,
            case when b.status in ('pending', 'counteroffered')
                      and (b.expires_at <= now() or b.cutoff_at <= now())
                 then 0 else b.held_quantity end as held_quantity,
            b.counteroffer_quantity, b.group_adults, b.group_children, b.request_note,
            b.requested_at, b.expires_at, b.cutoff_at, b.start_at,
            l.id as listing_id, l.type, l.area_name, l.city, l.country_code,
            l.time_zone,
            requester.public_code as requester_public_code,
            requester.gender as requester_gender,
            requester.profile_status as requester_profile_status,
            null::numeric as requester_score, 0::integer as requester_review_count
     from bookings b
     join listing_registry l on l.id = b.listing_id
     join accounts requester on requester.id = b.requester_account_id
     where l.owner_account_id = $1
     order by b.requested_at desc`,
    [ownerAccountId],
  );
  return result.rows;
}
