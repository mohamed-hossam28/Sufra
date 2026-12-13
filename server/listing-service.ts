import type { Pool, PoolClient } from "pg";
import { calculateLocalSunsetTime } from "./sunset-service";

export type ListingKind = "seat" | "meal" | "rahman";
export type RahmanServiceStatus = "serving" | "full";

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

export interface VolunteerRoleInput {
  title: string;
  duties: string;
  shiftStart: string;
  shiftEnd: string;
  slotCapacity: number;
}

export interface RahmanTableInput extends Omit<ListingBaseInput, "startTime" | "endTime"> {
  tableName: string;
  description: string;
  placeName: string;
  latitude: number;
  longitude: number;
  expectedWalkInCount: number;
  volunteerRoles?: VolunteerRoleInput[];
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

export async function createRahmanTable(
  pool: Db,
  ownerAccountId: string,
  input: RahmanTableInput,
): Promise<{ id: string }> {
  const schedule = {
    ...input,
    startTime: calculateLocalSunsetTime(input.eventDate, input.latitude, input.longitude, input.timeZone),
    endTime: "23:59",
  };
  return inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    await readStartAndEnd(client, schedule);
    const listing = await client.query<{ id: string }>(
      `insert into listing_registry
         (owner_account_id, type, area_place_id, area_name, city, country_code,
          event_date, time_zone)
       values ($1, 'rahman', $2, $3, $4, $5, $6, $7)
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
    if (!id) throw new Error("Rahman table insert returned no ID.");
    await client.query(
      `insert into rahman_tables
         (listing_id, table_name, description, place_name, latitude, longitude,
          expected_walk_in_count, serving_start, serving_end)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        input.tableName,
        input.description,
        input.placeName,
        input.latitude,
        input.longitude,
        input.expectedWalkInCount,
        schedule.startTime,
        schedule.endTime,
      ],
    );
    if (input.volunteerRoles && input.volunteerRoles.length > 0) {
      for (const role of input.volunteerRoles) {
        await readStartAndEnd(client, {
          ...input,
          startTime: role.shiftStart,
          endTime: role.shiftEnd,
        });
        await client.query(
          `insert into volunteer_roles
             (listing_id, title, duties, shift_start, shift_end, slot_capacity)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            id,
            role.title,
            role.duties,
            role.shiftStart,
            role.shiftEnd,
            role.slotCapacity,
          ],
        );
      }
    }
    return { id };
  });
}

const listingProjection = `
  select l.id, l.type, l.status, l.area_place_id, l.area_name, l.city,
         l.country_code, l.event_date::text as event_date, l.time_zone,
         ((l.event_date + coalesce(s.start_time, m.pickup_start, r.serving_start)) at time zone l.time_zone) as start_at,
         ((l.event_date + coalesce(s.end_time, m.pickup_end, r.serving_end)) at time zone l.time_zone) as end_at,
         coalesce(s.capacity, m.capacity, r.expected_walk_in_count) as published_capacity,
         case when l.type = 'rahman' then r.expected_walk_in_count
              else greatest(0, coalesce(s.capacity, m.capacity) - coalesce((
           select sum(b.held_quantity)::int
           from bookings b
           where b.listing_id = l.id
             and (
               (b.status in ('pending', 'counteroffered')
                 and b.expires_at > now() and b.cutoff_at > now())
               or b.status = 'confirmed'
             )
         ), 0)) end as available_quantity,
         owner.public_code as host_public_code,
         (select round(avg(rt.score)::numeric, 2)::float8
          from ratings rt where rt.rated_account_id = owner.id) as host_score,
         (select count(*)::int
          from ratings rt where rt.rated_account_id = owner.id) as host_review_count,
         s.audience, s.host_gender, s.household_details, s.description,
         m.food_details, m.dietary_details, m.allergens,
         r.table_name, r.description as table_description, r.place_name as public_place_name,
         r.latitude, r.longitude, r.expected_walk_in_count,
         case when l.type <> 'rahman' then null
              when l.status = 'cancelled' then 'cancelled'
              when ((l.event_date + r.serving_end) at time zone l.time_zone) <= now() then 'ended'
              when ((l.event_date + r.serving_start) at time zone l.time_zone) > now() then 'upcoming'
              else r.service_status
         end as service_status,
         case when l.type <> 'rahman' then 0
              else coalesce((
                select count(*)::int from volunteer_roles vr where vr.listing_id = l.id
              ), 0)
         end as volunteer_role_count,
         case when l.type <> 'rahman' then 0
              else coalesce((
                select sum(greatest(0, vr.slot_capacity - coalesce((
                  select sum(b.held_quantity)::int
                  from bookings b
                  where b.volunteer_role_id = vr.id
                    and (
                      (b.status in ('pending', 'counteroffered')
                        and b.expires_at > now() and b.cutoff_at > now())
                      or b.status = 'confirmed'
                    )
                ), 0)))::int
                from volunteer_roles vr
                where vr.listing_id = l.id
                  and vr.status = 'open'
                  and l.status = 'published'
                  and ((l.event_date + vr.shift_start) at time zone l.time_zone) > now()
              ), 0)
         end as open_volunteer_slots
  from listing_registry l
  join accounts owner on owner.id = l.owner_account_id
  left join seat_offers s on s.listing_id = l.id
  left join meal_offers m on m.listing_id = l.id
  left join rahman_tables r on r.listing_id = l.id
`;

export async function browseListings(pool: Pick<Pool, "query">) {
  const result = await pool.query(
    `${listingProjection}
     where l.status = 'published'
       and owner.account_status = 'active'
       and (
         (l.type in ('seat', 'meal')
           and ((l.event_date + coalesce(s.start_time, m.pickup_start)) at time zone l.time_zone) > now())
         or
         (l.type = 'rahman'
           and ((l.event_date + r.serving_end) at time zone l.time_zone) > now())
       )
     order by l.event_date, start_at, l.created_at desc`,
  );
  return result.rows;
}

export async function getPublicRahmanTable(pool: Pick<Pool, "query">, listingId: string) {
  const result = await pool.query(
    `${listingProjection}
     where l.id = $1
       and l.type = 'rahman'
       and l.status in ('published', 'cancelled')
       and owner.account_status = 'active'`,
    [listingId],
  );
  return result.rows[0] ?? null;
}

export async function getVolunteerRoles(pool: Pick<Pool, "query">, listingId: string) {
  const result = await pool.query(
    `select vr.id, vr.listing_id, vr.title, vr.duties,
            vr.shift_start::text as shift_start,
            vr.shift_end::text as shift_end,
            ((l.event_date + vr.shift_start) at time zone l.time_zone) as shift_start_at,
            ((l.event_date + vr.shift_end) at time zone l.time_zone) as shift_end_at,
            vr.slot_capacity, vr.status,
            l.event_date, l.time_zone, l.status as listing_status,
            coalesce(stats.confirmed_count, 0)::int as confirmed_count,
            coalesce(stats.held_count, 0)::int as held_count,
            greatest(0, vr.slot_capacity - coalesce(stats.held_count, 0))::int as available_slots,
            case
              when l.status <> 'published' or vr.status <> 'open' then 'closed'
              when ((l.event_date + vr.shift_start) at time zone l.time_zone) <= now() then 'cutoff_passed'
              when greatest(0, vr.slot_capacity - coalesce(stats.held_count, 0)) <= 0 then 'full'
              else 'open'
            end as display_status
     from volunteer_roles vr
     join listing_registry l on l.id = vr.listing_id
     join accounts owner on owner.id = l.owner_account_id
     left join lateral (
       select
         count(*) filter (where b.status = 'confirmed')::int as confirmed_count,
         coalesce(sum(b.held_quantity) filter (
           where (b.status in ('pending', 'counteroffered')
                  and b.expires_at > now() and b.cutoff_at > now())
              or b.status = 'confirmed'
         ), 0)::int as held_count
       from bookings b
       where b.volunteer_role_id = vr.id
     ) stats on true
     where vr.listing_id = $1
       and l.type = 'rahman'
       and l.status in ('published', 'cancelled')
       and owner.account_status = 'active'
     order by vr.shift_start asc, vr.created_at asc`,
    [listingId],
  );
  return result.rows;
}

export async function createVolunteerRole(
  pool: Db,
  ownerAccountId: string,
  listingId: string,
  input: VolunteerRoleInput,
): Promise<{ id: string }> {
  return inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    const listingResult = await client.query<{
      id: string;
      type: string;
      status: string;
      area_place_id: string;
      area_name: string;
      city: string;
      country_code: string;
      event_date: string;
      time_zone: string;
    }>(
      `select id, type, status, area_place_id, area_name, city, country_code,
              event_date::text as event_date, time_zone
       from listing_registry
       where id = $1 and owner_account_id = $2
       for update`,
      [listingId, ownerAccountId],
    );
    const listing = listingResult.rows[0];
    if (!listing || listing.type !== "rahman") {
      throw new ListingError("Rahman table not found.", 404, "listing_not_found");
    }
    if (listing.status !== "published") {
      throw new ListingError(
        "Volunteer roles can only be added to a published Rahman table.",
        409,
        "listing_not_editable",
      );
    }
    await readStartAndEnd(client, {
      areaPlaceId: listing.area_place_id,
      areaName: listing.area_name,
      city: listing.city,
      countryCode: listing.country_code,
      eventDate: listing.event_date,
      timeZone: listing.time_zone,
      startTime: input.shiftStart,
      endTime: input.shiftEnd,
    });
    const inserted = await client.query<{ id: string }>(
      `insert into volunteer_roles
         (listing_id, title, duties, shift_start, shift_end, slot_capacity)
       values ($1, $2, $3, $4, $5, $6)
       returning id`,
      [
        listingId,
        input.title,
        input.duties,
        input.shiftStart,
        input.shiftEnd,
        input.slotCapacity,
      ],
    );
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error("Volunteer role insert returned no ID.");
    await client.query("update listing_registry set updated_at = now() where id = $1", [listingId]);
    return { id };
  });
}

export async function updateVolunteerRole(
  pool: Db,
  ownerAccountId: string,
  listingId: string,
  roleId: string,
  input: { status?: "open" | "closed"; slotCapacity?: number },
): Promise<void> {
  await inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    const listingResult = await client.query<{ type: string; status: string }>(
      `select type, status from listing_registry
       where id = $1 and owner_account_id = $2 for update`,
      [listingId, ownerAccountId],
    );
    const listing = listingResult.rows[0];
    if (!listing || listing.type !== "rahman") {
      throw new ListingError("Rahman table not found.", 404, "listing_not_found");
    }
    if (listing.status !== "published") {
      throw new ListingError("Only published tables can update volunteer roles.", 409, "listing_not_editable");
    }
    const roleResult = await client.query<{ id: string; slot_capacity: number }>(
      `select id, slot_capacity from volunteer_roles
       where id = $1 and listing_id = $2 for update`,
      [roleId, listingId],
    );
    if (!roleResult.rows[0]) {
      throw new ListingError("Volunteer role not found on this Rahman table.", 404, "volunteer_role_not_found");
    }
    await expireDueForListing(client, listingId);
    if (input.slotCapacity !== undefined) {
      const committedResult = await client.query<{ committed: number }>(
        `select coalesce(sum(held_quantity), 0)::int as committed
         from bookings
         where volunteer_role_id = $1 and (
           (status in ('pending', 'counteroffered')
             and expires_at > now() and cutoff_at > now())
           or status = 'confirmed'
         )`,
        [roleId],
      );
      const committed = committedResult.rows[0]?.committed ?? 0;
      if (input.slotCapacity < committed) {
        throw new ListingError(
          `Role capacity cannot be reduced below ${committed} active applications.`,
          409,
          "capacity_below_commitments",
        );
      }
    }
    await client.query(
      `update volunteer_roles
       set status = coalesce($3, status),
           slot_capacity = coalesce($4, slot_capacity),
           updated_at = now()
       where id = $1 and listing_id = $2`,
      [roleId, listingId, input.status ?? null, input.slotCapacity ?? null],
    );
    await client.query("update listing_registry set updated_at = now() where id = $1", [listingId]);
  });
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
  tableName?: string;
  tableDescription?: string;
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
        (listing.type === "meal" && input.capacity > 100) ||
        (listing.type === "rahman" && input.capacity > 10000))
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
    } else if (listing.type === "meal") {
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
    } else {
      await client.query(
        `update rahman_tables
         set expected_walk_in_count = coalesce($2, expected_walk_in_count),
             table_name = coalesce($3, table_name),
             description = coalesce($4, description)
         where listing_id = $1`,
        [
          listingId,
          input.capacity ?? null,
          input.tableName ?? null,
          input.tableDescription ?? null,
        ],
      );
    }
    await client.query(
      "update listing_registry set updated_at = now() where id = $1",
      [listingId],
    );
  });
}

export async function updateRahmanServiceStatus(
  pool: Db,
  ownerAccountId: string,
  listingId: string,
  serviceStatus: RahmanServiceStatus,
): Promise<void> {
  await inTransaction(pool, async (client) => {
    await assertEligibleOwner(client, ownerAccountId);
    const result = await client.query<{
      type: string;
      listing_status: string;
      start_at: Date;
      end_at: Date;
    }>(
      `select l.type, l.status as listing_status,
              ((l.event_date + r.serving_start) at time zone l.time_zone) as start_at,
              ((l.event_date + r.serving_end) at time zone l.time_zone) as end_at
       from listing_registry l
       join rahman_tables r on r.listing_id = l.id
       where l.id = $1 and l.owner_account_id = $2
       for update of l, r`,
      [listingId, ownerAccountId],
    );
    const listing = result.rows[0];
    if (!listing || listing.type !== "rahman") {
      throw new ListingError("Rahman table not found.", 404, "listing_not_found");
    }
    if (listing.listing_status !== "published") {
      throw new ListingError("Only published tables can change service status.", 409, "listing_not_editable");
    }
    const now = new Date();
    if (now < listing.start_at) {
      throw new ListingError("Service status can be changed once serving begins.", 409, "service_not_started");
    }
    if (now >= listing.end_at) {
      throw new ListingError("This table's serving window has ended.", 409, "service_ended");
    }
    await client.query(
      "update rahman_tables set service_status = $2 where listing_id = $1",
      [listingId, serviceStatus],
    );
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
            b.late_cancelled, b.volunteer_role_id,
            vr.title as volunteer_role_title,
            vr.duties as volunteer_role_duties,
            vr.shift_start::text as volunteer_shift_start,
            vr.shift_end::text as volunteer_shift_end,
            l.id as listing_id, l.type, l.status as listing_status,
            l.area_name, l.city, l.country_code, l.event_date::text as event_date, l.time_zone,
            rt.table_name, rt.place_name as public_place_name,
            owner.public_code as host_public_code,
            (select round(avg(rat.score)::numeric, 2)::float8
             from ratings rat where rat.rated_account_id = owner.id) as host_score,
            (select count(*)::int
             from ratings rat where rat.rated_account_id = owner.id) as host_review_count,
            my_rating.score as my_rating_score,
            c.id as chat_id
     from bookings b
     join listing_registry l on l.id = b.listing_id
     join accounts owner on owner.id = l.owner_account_id
     left join volunteer_roles vr on vr.id = b.volunteer_role_id
     left join rahman_tables rt on rt.listing_id = l.id
     left join ratings my_rating
       on my_rating.booking_id = b.id and my_rating.rater_account_id = $1
     left join reservation_chats c on c.booking_id = b.id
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
            b.requested_at, b.expires_at, b.cutoff_at, b.start_at, b.rating_eligible_at,
            b.volunteer_role_id,
            vr.title as volunteer_role_title,
            vr.duties as volunteer_role_duties,
            vr.shift_start::text as volunteer_shift_start,
            vr.shift_end::text as volunteer_shift_end,
            l.id as listing_id, l.type, l.area_name, l.city, l.country_code,
            l.event_date::text as event_date, l.time_zone,
            rt.table_name, rt.place_name as public_place_name,
            requester.public_code as requester_public_code,
            requester.gender as requester_gender,
            requester.profile_status as requester_profile_status,
            (select round(avg(rat.score)::numeric, 2)::float8
             from ratings rat where rat.rated_account_id = requester.id) as requester_score,
            (select count(*)::int
             from ratings rat where rat.rated_account_id = requester.id) as requester_review_count,
            my_rating.score as my_rating_score,
            c.id as chat_id
     from bookings b
     join listing_registry l on l.id = b.listing_id
     left join volunteer_roles vr on vr.id = b.volunteer_role_id
     left join rahman_tables rt on rt.listing_id = l.id
     join accounts requester on requester.id = b.requester_account_id
     left join ratings my_rating
       on my_rating.booking_id = b.id and my_rating.rater_account_id = $1
     left join reservation_chats c on c.booking_id = b.id
     where l.owner_account_id = $1
     order by b.requested_at desc`,
    [ownerAccountId],
  );
  return result.rows;
}
