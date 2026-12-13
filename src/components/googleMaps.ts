/// <reference types="google.maps" />

let mapsPromise: Promise<void> | null = null;
const areaCenterCache = new Map<string, Promise<{ lat: number; lng: number } | null>>();

export function loadGoogleMaps(): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (mapsPromise) return mapsPromise;
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.reject(new Error("Google Maps is not configured."));

  mapsPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=places&loading=async`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      mapsPromise = null;
      reject(new Error("Google Maps could not be loaded."));
    };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

export async function resolveApproximateListingCenter(
  listing: {
    area_place_id: string;
    area_name: string;
    city: string;
    country_code: string;
  },
): Promise<{ lat: number; lng: number } | null> {
  const cacheKey = `${listing.area_place_id}|${listing.area_name}|${listing.city}|${listing.country_code}`;
  const cached = areaCenterCache.get(cacheKey);
  if (cached) return cached;

  const lookup = (async () => {
    const countryName = listing.country_code
      ? new Intl.DisplayNames(["en"], { type: "region" }).of(listing.country_code.toUpperCase()) || listing.country_code
      : "";
    const query = [listing.area_name, listing.city, countryName].filter(Boolean).join(", ");

    try {
      await loadGoogleMaps();
      const places = await google.maps.importLibrary("places") as google.maps.PlacesLibrary;
      const placeId = listing.area_place_id;
      if (placeId && !/^(manual:|osm:)/i.test(placeId)) {
        const place = new places.Place({ id: placeId });
        await place.fetchFields({ fields: ["location"] });
        if (place.location) return { lat: place.location.lat(), lng: place.location.lng() };
      }

      if (!query) return null;
      const result = await places.Place.searchByText({
        textQuery: query,
        fields: ["location"],
        maxResultCount: 1,
      });
      const location = result.places[0]?.location;
      if (location) return { lat: location.lat(), lng: location.lng() };
    } catch {
      // Fall back to OpenStreetMap Nominatim when Google Maps is not configured
    }

    if (!query) return null;
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "1");
      url.searchParams.set("q", query);
      if (listing.country_code) {
        url.searchParams.set("countrycodes", listing.country_code.toLowerCase());
      }
      const response = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return null;
      const rows = (await response.json()) as Array<{ lat?: string; lon?: string }>;
      const lat = Number(rows[0]?.lat);
      const lng = Number(rows[0]?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      // Round to 2 decimals (~1.1 km) so approximate areas never reveal exact locations.
      return {
        lat: Math.round(lat * 100) / 100,
        lng: Math.round(lng * 100) / 100,
      };
    } catch {
      return null;
    }
  })();
  areaCenterCache.set(cacheKey, lookup);
  const result = await lookup;
  if (!result) areaCenterCache.delete(cacheKey);
  return result;
}
