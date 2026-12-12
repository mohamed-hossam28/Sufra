import { roundApproximateCoordinate } from "./location-resolver";

export interface SunsetLookupInput {
  areaName: string;
  city: string;
  countryCode: string;
  eventDate: string;
  timeZone: string;
}

interface GeocodingResult {
  lat?: string;
  lon?: string;
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

export class SunsetResolutionError extends Error {
  constructor(message = "We could not determine local sunset for this neighborhood.") {
    super(message);
    this.name = "SunsetResolutionError";
  }
}

const coordinateCache = new Map<string, { coordinates: Coordinates; expiresAt: number }>();
const pendingLookups = new Map<string, Promise<Coordinates | null>>();
let nominatimQueue: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

function validDateParts(date: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

function dayOfYear(date: Date): number {
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - yearStart) / 86_400_000) + 1;
}

function sunsetUtcHours(date: Date, latitude: number, longitude: number): number {
  const longitudeHour = longitude / 15;
  const approximateTime = dayOfYear(date) + (18 - longitudeHour) / 24;
  const meanAnomaly = 0.9856 * approximateTime - 3.289;
  const trueLongitude = normalizeDegrees(
    meanAnomaly +
      1.916 * Math.sin((meanAnomaly * Math.PI) / 180) +
      0.02 * Math.sin((2 * meanAnomaly * Math.PI) / 180) +
      282.634,
  );

  let rightAscension =
    (Math.atan(0.91764 * Math.tan((trueLongitude * Math.PI) / 180)) * 180) / Math.PI;
  rightAscension = normalizeDegrees(rightAscension);
  const longitudeQuadrant = Math.floor(trueLongitude / 90) * 90;
  const rightAscensionQuadrant = Math.floor(rightAscension / 90) * 90;
  rightAscension = (rightAscension + longitudeQuadrant - rightAscensionQuadrant) / 15;

  const sinDeclination =
    0.39782 * Math.sin((trueLongitude * Math.PI) / 180);
  const cosDeclination = Math.cos(Math.asin(sinDeclination));
  const latitudeRadians = (latitude * Math.PI) / 180;
  const cosineHourAngle =
    (Math.cos((90.833 * Math.PI) / 180) -
      sinDeclination * Math.sin(latitudeRadians)) /
    (cosDeclination * Math.cos(latitudeRadians));

  if (cosineHourAngle < -1 || cosineHourAngle > 1) {
    throw new SunsetResolutionError("Sunset is not available for this location and date.");
  }

  const hourAngle = (Math.acos(cosineHourAngle) * 180) / Math.PI / 15;
  const localMeanTime = hourAngle + rightAscension - 0.06571 * approximateTime - 6.622;
  return localMeanTime - longitudeHour;
}

function localDateTimeParts(
  instant: Date,
  timeZone: string,
): { date: string; hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    hour: part("hour"),
    minute: part("minute"),
  };
}

export function calculateLocalSunsetTime(
  eventDate: string,
  latitude: number,
  longitude: number,
  timeZone: string,
): string {
  const dateParts = validDateParts(eventDate);
  if (!dateParts) throw new SunsetResolutionError("Choose a valid event date.");
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new SunsetResolutionError("Could not determine a valid approximate location.");
  }

  try {
    new Intl.DateTimeFormat("en", { timeZone }).format();
  } catch {
    throw new SunsetResolutionError("Choose a valid local time zone.");
  }

  const eventMidnightUtc = Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day);
  for (const offsetDays of [-1, 0, 1]) {
    const candidateMidnight = new Date(eventMidnightUtc + offsetDays * 86_400_000);
    const utcHours = sunsetUtcHours(candidateMidnight, latitude, longitude);
    const sunsetInstant = new Date(candidateMidnight.getTime() + utcHours * 3_600_000);
    const localParts = localDateTimeParts(sunsetInstant, timeZone);
    if (localParts.date === eventDate) {
      return `${localParts.hour}:${localParts.minute}`;
    }
  }

  throw new SunsetResolutionError("Could not determine local sunset for this event date.");
}

async function requestNominatim(
  url: URL,
  fetchImpl: typeof fetch,
): Promise<Response | null> {
  const currentRequest = nominatimQueue.then(async () => {
    const waitMs = Math.max(0, 1100 - (Date.now() - lastNominatimRequestAt));
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    lastNominatimRequestAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      return await fetchImpl(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "Sufra/1.0 (approximate sunset calculation)",
        },
        signal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  });
  nominatimQueue = currentRequest.then(
    () => undefined,
    () => undefined,
  );
  return currentRequest;
}

async function geocodeApproximateArea(
  input: Pick<SunsetLookupInput, "areaName" | "city" | "countryCode">,
  fetchImpl: typeof fetch,
): Promise<Coordinates | null> {
  const areaName = input.areaName.trim();
  const city = input.city.trim();
  const countryCode = input.countryCode.trim().toUpperCase();
  if (!areaName || !city || !/^[A-Z]{2}$/.test(countryCode)) return null;

  const key = `${areaName},${city},${countryCode}`.toLocaleLowerCase();
  const cached = coordinateCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.coordinates;

  const existing = pendingLookups.get(key);
  if (existing) return existing;

  const lookup = (async () => {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("q", `${areaName}, ${city}, ${countryCode}`);
    url.searchParams.set("countrycodes", countryCode.toLowerCase());

    const response = await requestNominatim(url, fetchImpl);
    if (!response?.ok) return null;
    const data = (await response.json().catch(() => [])) as GeocodingResult[];
    const result = data[0];
    const latitude = Number(result?.lat);
    const longitude = Number(result?.lon);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null;
    }

    const coordinates = {
      latitude: roundApproximateCoordinate(latitude),
      longitude: roundApproximateCoordinate(longitude),
    };
    coordinateCache.set(key, {
      coordinates,
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    return coordinates;
  })();
  pendingLookups.set(key, lookup);
  try {
    return await lookup;
  } finally {
    pendingLookups.delete(key);
  }
}

export async function resolveLocalSunsetTime(
  input: SunsetLookupInput,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const coordinates = await geocodeApproximateArea(input, fetchImpl);
  if (!coordinates) {
    throw new SunsetResolutionError(
      "We could not find this neighborhood. Check the area, city, and country code, or choose a different neighborhood.",
    );
  }
  return calculateLocalSunsetTime(
    input.eventDate,
    coordinates.latitude,
    coordinates.longitude,
    input.timeZone,
  );
}
