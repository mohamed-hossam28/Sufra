import type { MarketplaceListing, OfferKind } from "./account";

export interface DiscoveryArea {
  placeId: string;
  areaName: string;
  city: string;
  countryCode: string;
  label: string;
  latitude?: number;
  longitude?: number;
}

export interface ApproximateCenter {
  lat: number;
  lng: number;
}

export interface ListingDiscoveryFilters {
  kind: "all" | OfferKind;
  eventDate: string;
  area: DiscoveryArea | null;
  includeNearby: boolean;
  centers?: ReadonlyMap<string, ApproximateCenter>;
  radiusKm?: number;
}

export function distanceBetweenKm(a: ApproximateCenter, b: ApproximateCenter): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = radians(b.lat - a.lat);
  const lngDelta = radians(b.lng - a.lng);
  const haversine =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lngDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function formatDistanceFromSelectedArea(distanceKm: number, language: "en" | "ar"): string {
  const distance = distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm).toString();
  return language === "ar"
    ? `على بُعد نحو ${distance} كم من المنطقة المحددة`
    : `~${distance} km from selected area`;
}

function normalize(value: string | null | undefined): string {
  return (value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function sameArea(listing: MarketplaceListing, area: DiscoveryArea): boolean {
  if (listing.area_place_id === area.placeId) return true;
  const targetArea = normalize(area.areaName);
  const targetLabel = normalize(area.label);
  const listingArea = normalize(listing.area_name);
  const city = normalize(area.city);
  return (
    (targetArea.length > 1 && listingArea === targetArea) ||
    (targetLabel.length > 1 && listingArea === targetLabel) ||
    (city.length > 1 && normalize(listing.city) === city && targetArea === city)
  );
}

export function filterMarketplaceListings(
  listings: MarketplaceListing[],
  filters: ListingDiscoveryFilters,
): MarketplaceListing[] {
  const radiusKm = filters.radiusKm ?? 25;
  return listings.filter((listing) => {
    if (filters.kind !== "all" && listing.type !== filters.kind) return false;
    if (filters.eventDate && listing.event_date.slice(0, 10) !== filters.eventDate) return false;
    if (
      listing.type === "rahman" &&
      (listing.status === "cancelled" || listing.service_status === "cancelled" || listing.service_status === "ended")
    ) {
      return false;
    }
    if (!filters.area) return true;
    if (listing.country_code.toUpperCase() !== filters.area.countryCode.toUpperCase()) return false;
    if (sameArea(listing, filters.area)) return true;
    if (
      !filters.includeNearby ||
      filters.area.latitude === undefined ||
      filters.area.longitude === undefined
    ) return false;
    const center = filters.centers?.get(listing.id);
    if (!center) return false;
    return distanceBetweenKm(
      { lat: filters.area.latitude, lng: filters.area.longitude },
      center,
    ) <= radiusKm;
  });
}
