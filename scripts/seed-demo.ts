import { Pool, type PoolClient } from "pg";

const requiredTarget = "--target=development";

if (!process.argv.includes(requiredTarget)) {
  throw new Error(`Refusing to seed without ${requiredTarget}.`);
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed when NODE_ENV is production.");
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured for the development database.");
}

const ids = {
  accounts: {
    cairoHost: "10000000-0000-4000-8000-000000000001",
    usHost: "10000000-0000-4000-8000-000000000002",
    raceVolunteerA: "10000000-0000-4000-8000-000000000003",
    raceVolunteerB: "10000000-0000-4000-8000-000000000004",
  },
  listings: {
    cairoSeats: "20000000-0000-4000-8000-000000000001",
    cairoMeals: "20000000-0000-4000-8000-000000000002",
    cairoTable: "20000000-0000-4000-8000-000000000003",
    usRaceSeats: "20000000-0000-4000-8000-000000000004",
    usMeals: "20000000-0000-4000-8000-000000000005",
  },
  volunteerRole: "30000000-0000-4000-8000-000000000001",
};

const accounts = [
  { id: ids.accounts.cairoHost, slug: "cairo-host", publicCode: "SFDEMO01", gender: "woman" },
  { id: ids.accounts.usHost, slug: "us-host", publicCode: "SFDEMO02", gender: "man" },
  { id: ids.accounts.raceVolunteerA, slug: "race-volunteer-a", publicCode: "SFDEMO03", gender: "woman" },
  { id: ids.accounts.raceVolunteerB, slug: "race-volunteer-b", publicCode: "SFDEMO04", gender: "man" },
];

function futureLocalDate(timeZone: string, daysAhead: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  const date = new Date(Date.UTC(part("year"), part("month") - 1, part("day") + daysAhead));
  return date.toISOString().slice(0, 10);
}

async function insertAccount(client: PoolClient, account: (typeof accounts)[number]): Promise<void> {
  const clerkUserId = `sufra-demo:${account.slug}`;
  const result = await client.query(
    `insert into accounts
       (id, clerk_user_id, verified_email_key, public_code, role, account_status,
        gender, profile_status, adult_confirmed_at)
     values ($1, $2, $3, $4, 'participant', 'active', $5, 'worker', now())
     on conflict (id) do update
       set role = 'participant',
           account_status = 'active',
           gender = excluded.gender,
           profile_status = 'worker',
           adult_confirmed_at = coalesce(accounts.adult_confirmed_at, now())
       where accounts.clerk_user_id = excluded.clerk_user_id
     returning id`,
    [
      account.id,
      clerkUserId,
      `synthetic:${account.slug}`,
      account.publicCode,
      account.gender,
    ],
  );
  if (result.rowCount !== 1) {
    throw new Error(`Synthetic account ID is already owned by another record: ${account.slug}.`);
  }
}

interface SeedListing {
  id: string;
  ownerId: string;
  type: "seat" | "meal" | "rahman";
  areaPlaceId: string;
  areaName: string;
  city: string;
  countryCode: string;
  timeZone: string;
}

async function insertListing(
  client: PoolClient,
  listing: SeedListing,
  eventDate: string,
): Promise<void> {
  await client.query(
    `insert into listing_registry
       (id, owner_account_id, type, status, area_place_id, area_name, city,
        country_code, event_date, time_zone)
     values ($1, $2, $3, 'published', $4, $5, $6, $7, $8, $9)
     on conflict (id) do nothing`,
    [
      listing.id,
      listing.ownerId,
      listing.type,
      listing.areaPlaceId,
      listing.areaName,
      listing.city,
      listing.countryCode,
      eventDate,
      listing.timeZone,
    ],
  );
  const existing = await client.query<{
    owner_account_id: string;
    type: string;
  }>(
    "select owner_account_id, type from listing_registry where id = $1",
    [listing.id],
  );
  const row = existing.rows[0];
  if (!row || row.owner_account_id !== listing.ownerId || row.type !== listing.type) {
    throw new Error(`Synthetic listing ID conflicts with a different record: ${listing.id}.`);
  }
}

async function seed(): Promise<void> {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const existingDate = await client.query<{ event_date: string }>(
      "select event_date::text from listing_registry where id = $1",
      [ids.listings.cairoSeats],
    );
    const eventDate = existingDate.rows[0]?.event_date ?? futureLocalDate("Africa/Cairo", 30);

    for (const account of accounts) await insertAccount(client, account);

    const moqattam = {
      areaPlaceId: "manual:sufra-demo-moqattam",
      areaName: "Moqattam",
      city: "Cairo",
      countryCode: "EG",
      timeZone: "Africa/Cairo",
    };
    const usArea = {
      areaPlaceId: "manual:sufra-demo-queens",
      areaName: "Astoria",
      city: "New York",
      countryCode: "US",
      timeZone: "America/New_York",
    };
    const listings: SeedListing[] = [
      {
        id: ids.listings.cairoSeats,
        ownerId: ids.accounts.cairoHost,
        type: "seat",
        ...moqattam,
      },
      {
        id: ids.listings.cairoMeals,
        ownerId: ids.accounts.cairoHost,
        type: "meal",
        ...moqattam,
      },
      {
        id: ids.listings.cairoTable,
        ownerId: ids.accounts.cairoHost,
        type: "rahman",
        ...moqattam,
      },
      {
        id: ids.listings.usRaceSeats,
        ownerId: ids.accounts.usHost,
        type: "seat",
        ...usArea,
      },
      {
        id: ids.listings.usMeals,
        ownerId: ids.accounts.usHost,
        type: "meal",
        ...usArea,
      },
    ];
    for (const listing of listings) await insertListing(client, listing, eventDate);

    await client.query(
      `insert into seat_offers
         (listing_id, capacity, start_time, end_time, audience, host_gender,
          household_details, description)
       values ($1, 3, '18:00', '19:00', 'everyone', 'woman',
               'Synthetic demo household.', 'Three published Cairo demo seats.')
       on conflict (listing_id) do nothing`,
      [ids.listings.cairoSeats],
    );
    await client.query(
      `insert into meal_offers
         (listing_id, capacity, pickup_start, pickup_end, food_details, dietary_details, allergens)
       values ($1, 5, '18:00', '19:00', 'Synthetic demo iftar portions.', '', '')
       on conflict (listing_id) do nothing`,
      [ids.listings.cairoMeals],
    );
    await client.query(
      `insert into rahman_tables
         (listing_id, table_name, description, place_name, latitude, longitude,
          expected_walk_in_count, serving_start, serving_end, service_status)
       values ($1, 'Moqattam Community Iftar', 'Synthetic public walk-in table for the Sufra demo.',
               'Moqattam Demo Hub', 29.985, 31.324, 40, '17:00', '23:59', 'serving')
       on conflict (listing_id) do nothing`,
      [ids.listings.cairoTable],
    );
    await client.query(
      `insert into seat_offers
         (listing_id, capacity, start_time, end_time, audience, host_gender,
          household_details, description)
       values ($1, 1, '18:00', '19:00', 'everyone', 'man',
               'Synthetic US race fixture.', 'One seat for last-place race checks.')
       on conflict (listing_id) do nothing`,
      [ids.listings.usRaceSeats],
    );
    await client.query(
      `insert into meal_offers
         (listing_id, capacity, pickup_start, pickup_end, food_details, dietary_details, allergens)
       values ($1, 2, '18:00', '19:00', 'Synthetic US demo portions.', '', '')
       on conflict (listing_id) do nothing`,
      [ids.listings.usMeals],
    );
    await client.query(
      `insert into volunteer_roles
         (id, listing_id, title, duties, shift_start, shift_end, slot_capacity, status)
       values ($1, $2, 'Welcome volunteers', 'Help guests find the serving area.',
               '17:00', '18:00', 2, 'open')
       on conflict (id) do nothing`,
      [ids.volunteerRole, ids.listings.cairoTable],
    );

    const currentTotals = await client.query<{
      seats: number;
      meals: number;
      tables: number;
    }>(
      `select coalesce(sum(s.capacity), 0)::int as seats,
              coalesce(sum(m.capacity), 0)::int as meals,
              count(distinct r.listing_id)::int as tables
       from listing_registry l
       left join seat_offers s on s.listing_id = l.id
       left join meal_offers m on m.listing_id = l.id
       left join rahman_tables r on r.listing_id = l.id
       where l.status = 'published'
         and l.country_code = 'EG'
         and l.area_place_id = 'manual:sufra-demo-moqattam'
         and l.event_date = $1::date`,
      [eventDate],
    );
    const totals = currentTotals.rows[0];
    if (!totals) throw new Error("Could not read the seeded Cairo totals.");

    await client.query("commit");
    console.log("Synthetic Sufra development data is ready.");
    console.log(`Cairo walkthrough date: ${eventDate} (Africa/Cairo)`);
    console.log(
      `Current published Cairo totals: ${totals.seats} seats, ${totals.meals} meals, ${totals.tables} original Rahman table${totals.tables === 1 ? "" : "s"}.`,
    );
    console.log("US fixtures: 1-seat race listing, 2 meal portions, two independent race participants.");
    console.log(`Original table share path: /offers/${ids.listings.cairoTable}`);
    console.log("Existing synthetic bookings and listing status changes are preserved on reruns.");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

void seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Synthetic data seed failed.");
  process.exitCode = 1;
});
