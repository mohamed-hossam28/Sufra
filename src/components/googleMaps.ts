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
    try {
      await loadGoogleMaps();
      const places = await google.maps.importLibrary("places") as google.maps.PlacesLibrary;
      const placeId = listing.area_place_id;
      if (placeId && !/^(manual:|osm:)/i.test(placeId)) {
        const place = new places.Place({ id: placeId });
        await place.fetchFields({ fields: ["location"] });
        if (place.location) return { lat: place.location.lat(), lng: place.location.lng() };
      }

      const countryName = listing.country_code
        ? new Intl.DisplayNames(["en"], { type: "region" }).of(listing.country_code.toUpperCase()) || listing.country_code
        : "";
      const query = [listing.area_name, listing.city, countryName].filter(Boolean).join(", ");
      if (!query) return null;
      const result = await places.Place.searchByText({
        textQuery: query,
        fields: ["location"],
        maxResultCount: 1,
      });
      const location = result.places[0]?.location;
      return location ? { lat: location.lat(), lng: location.lng() } : null;
    } catch {
      return null;
    }
  })();
  areaCenterCache.set(cacheKey, lookup);
  const result = await lookup;
  if (!result) areaCenterCache.delete(cacheKey);
  return result;
}
