import type { Pool } from "pg";

export interface PublishedTotalsFilter {
  eventDate?: string;
  countryCode?: string;
  areaPlaceIds?: string[];
}

export interface PublishedTotals {
  seats: number;
  meals: number;
  tables: number;
}

export interface DashboardAreaOption {
  area_place_id: string;
  area_name: string;
  city: string;
  country_code: string;
}

export async function getPublishedTotals(
  pool: Pick<Pool, "query">,
  filter: PublishedTotalsFilter,
): Promise<PublishedTotals> {
  const areaPlaceIds = filter.areaPlaceIds?.length ? [...new Set(filter.areaPlaceIds)] : null;
  const result = await pool.query<{
    seats: number;
    meals: number;
    tables: number;
  }>(
    `select coalesce(sum(s.capacity), 0)::int as seats,
            coalesce(sum(m.capacity), 0)::int as meals,
            count(distinct r.listing_id)::int as tables
     from listing_registry l
     join accounts owner on owner.id = l.owner_account_id
     left join seat_offers s on s.listing_id = l.id
     left join meal_offers m on m.listing_id = l.id
     left join rahman_tables r on r.listing_id = l.id
     where l.status = 'published'
       and owner.account_status = 'active'
       and ($1::date is null or l.event_date = $1::date)
       and ($2::text is null or upper(l.country_code) = upper($2))
       and ($3::text[] is null or l.area_place_id = any($3::text[]))`,
    [filter.eventDate ?? null, filter.countryCode ?? null, areaPlaceIds],
  );
  const totals = result.rows[0];
  if (!totals) throw new Error("Published totals query returned no row.");
  return {
    seats: Number(totals.seats),
    meals: Number(totals.meals),
    tables: Number(totals.tables),
  };
}

export async function getDashboardAreaOptions(
  pool: Pick<Pool, "query">,
  filter: Pick<PublishedTotalsFilter, "eventDate" | "countryCode">,
): Promise<DashboardAreaOption[]> {
  const result = await pool.query<DashboardAreaOption>(
    `select l.area_place_id,
            min(l.area_name) as area_name,
            min(l.city) as city,
            min(l.country_code) as country_code
     from listing_registry l
     join accounts owner on owner.id = l.owner_account_id
     where l.status = 'published'
       and owner.account_status = 'active'
       and upper(l.country_code) = upper($1)
       and ($2::date is null or l.event_date = $2::date)
     group by l.area_place_id
     order by min(l.city), min(l.area_name), l.area_place_id`,
    [filter.countryCode, filter.eventDate ?? null],
  );
  return result.rows;
}
