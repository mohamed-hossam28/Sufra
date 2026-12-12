export interface ApproximateLocationResult {
  areaName: string;
  city: string;
  countryCode: string;
  areaPlaceId: string;
}

interface NominatimAddress {
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  borough?: string;
  district?: string;
  town?: string;
  village?: string;
  city?: string;
  municipality?: string;
  state_district?: string;
  county?: string;
  state?: string;
  country_code?: string;
}

interface NominatimResponse {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
}

export function roundApproximateCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

export function extractApproximateLocation(
  payload: NominatimResponse,
  roundedLat: number,
  roundedLng: number,
): ApproximateLocationResult | null {
  const address = payload.address ?? {};
  const city = firstNonEmpty(
    address.city,
    address.town,
    address.municipality,
    address.state_district,
    address.state,
    address.county,
  );
  const areaName = firstNonEmpty(
    address.neighbourhood,
    address.suburb,
    address.quarter,
    address.city_district,
    address.borough,
    address.district,
    address.village,
    address.town,
    payload.name,
    city,
  );
  const rawCountry = address.country_code?.trim().toUpperCase() ?? "";
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "";

  if (!areaName || !city || !countryCode) {
    return null;
  }

  const areaPlaceId =
    payload.osm_type && payload.osm_id
      ? `osm:${payload.osm_type}:${payload.osm_id}`
      : `approx:${roundedLat.toFixed(2)},${roundedLng.toFixed(2)}`;

  return {
    areaName: areaName.slice(0, 120),
    city: city.slice(0, 120),
    countryCode,
    areaPlaceId: areaPlaceId.slice(0, 200),
  };
}

export async function resolveApproximateLocation(
  latitude: number,
  longitude: number,
  language: "en" | "ar" = "en",
  fetchImpl: typeof fetch = fetch,
): Promise<ApproximateLocationResult | null> {
  const roundedLat = roundApproximateCoordinate(latitude);
  const roundedLng = roundApproximateCoordinate(longitude);

  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", roundedLat.toFixed(2));
  url.searchParams.set("lon", roundedLng.toFixed(2));
  url.searchParams.set("zoom", "14");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", language === "ar" ? "ar,en" : "en");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);

  try {
    const response = await fetchImpl(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "Sufra/1.0 (approximate neighborhood lookup)",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as NominatimResponse;
    return extractApproximateLocation(data, roundedLat, roundedLng);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
