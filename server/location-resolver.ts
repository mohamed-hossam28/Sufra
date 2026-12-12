export interface ApproximateLocationResult {
  areaName: string;
  city: string;
  countryCode: string;
  areaPlaceId: string;
}

export interface ExactLocationResult {
  streetAddress: string;
  areaName: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  areaPlaceId: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  residential?: string;
  amenity?: string;
  building?: string;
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
  province?: string;
  region?: string;
  country?: string;
  country_code?: string;
}

interface NominatimResponse {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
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

export function extractExactLocation(
  payload: NominatimResponse,
  fallbackLat?: number,
  fallbackLng?: number,
): ExactLocationResult | null {
  const address = payload.address ?? {};
  const parsedLat = payload.lat !== undefined ? Number(payload.lat) : NaN;
  const parsedLng = payload.lon !== undefined ? Number(payload.lon) : NaN;
  const latitude =
    fallbackLat !== undefined && Number.isFinite(fallbackLat)
      ? fallbackLat
      : Number.isFinite(parsedLat)
        ? parsedLat
        : NaN;
  const longitude =
    fallbackLng !== undefined && Number.isFinite(fallbackLng)
      ? fallbackLng
      : Number.isFinite(parsedLng)
        ? parsedLng
        : NaN;

  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const streetLine = [address.house_number?.trim(), address.road?.trim()]
    .filter(Boolean)
    .join(" ");
  const firstDisplaySegment = payload.display_name?.split(",")[0]?.trim();
  const streetAddress = firstNonEmpty(
    streetLine,
    address.road,
    address.pedestrian,
    address.residential,
    address.footway,
    address.amenity,
    address.building,
    payload.name,
    address.neighbourhood,
    address.suburb,
    firstDisplaySegment,
  );
  const city = firstNonEmpty(
    address.city,
    address.town,
    address.municipality,
    address.village,
    address.state_district,
    address.state,
    address.county,
  );
  const region = firstNonEmpty(
    address.state,
    address.province,
    address.region,
    address.state_district,
    address.county,
    city,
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
    region,
    city,
  );
  const rawCountry = address.country_code?.trim().toUpperCase() ?? "";
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "";
  const country = firstNonEmpty(address.country, countryCode);

  if (!city || !countryCode) {
    return null;
  }

  const areaPlaceId =
    payload.osm_type && payload.osm_id
      ? `osm:${payload.osm_type}:${payload.osm_id}`
      : `exact:${latitude.toFixed(5)},${longitude.toFixed(5)}`;

  const resolvedStreet = streetAddress || areaName || city;
  const displayName = firstNonEmpty(
    payload.display_name,
    [resolvedStreet, city, region, country].filter(Boolean).join(", "),
  );

  return {
    streetAddress: resolvedStreet.slice(0, 240),
    areaName: (areaName || city).slice(0, 120),
    city: city.slice(0, 120),
    region: (region || city).slice(0, 120),
    country: country.slice(0, 120),
    countryCode,
    areaPlaceId: areaPlaceId.slice(0, 200),
    displayName: displayName.slice(0, 300),
    latitude,
    longitude,
  };
}

export async function resolveExactLocation(
  latitude: number,
  longitude: number,
  language: "en" | "ar" = "en",
  fetchImpl: typeof fetch = fetch,
): Promise<ExactLocationResult | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", language === "ar" ? "ar,en" : "en");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetchImpl(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "Sufra/1.0 (public Rahman table location lookup)",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as NominatimResponse;
    return extractExactLocation(data, latitude, longitude);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function geocodeExactAddress(
  input: {
    streetAddress: string;
    city: string;
    region: string;
    country: string;
    language?: "en" | "ar";
  },
  fetchImpl: typeof fetch = fetch,
): Promise<ExactLocationResult | null> {
  const language = input.language ?? "en";
  const queries = [
    [input.streetAddress, input.city, input.region, input.country].filter(Boolean).join(", "),
    [input.streetAddress, input.city, input.country].filter(Boolean).join(", "),
    [input.city, input.region, input.country].filter(Boolean).join(", "),
  ].filter((q, idx, arr) => q.trim().length > 0 && arr.indexOf(q) === idx);

  for (const query of queries) {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", query);
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "1");
    url.searchParams.set("accept-language", language === "ar" ? "ar,en" : "en");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetchImpl(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "Sufra/1.0 (public Rahman table address geocode)",
        },
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const results = (await response.json()) as NominatimResponse[];
      const first = results[0];
      if (!first) continue;
      const extracted = extractExactLocation(first);
      if (extracted) {
        return {
          ...extracted,
          streetAddress: input.streetAddress.trim().slice(0, 240) || extracted.streetAddress,
          city: extracted.city || input.city.trim().slice(0, 120),
          region: extracted.region || input.region.trim().slice(0, 120),
          country: extracted.country || input.country.trim().slice(0, 120),
        };
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}
