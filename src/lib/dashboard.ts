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

export interface PublishedTotalsFilters {
  eventDate?: string;
  countryCode?: string;
  areaPlaceIds?: string[];
}
