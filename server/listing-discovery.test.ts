import assert from "node:assert/strict";
import { test } from "node:test";
import type { MarketplaceListing } from "../src/lib/account";
import {
  distanceBetweenKm,
  filterMarketplaceListings,
  formatDistanceFromSelectedArea,
} from "../src/lib/listing-discovery";

function listing(overrides: Partial<MarketplaceListing>): MarketplaceListing {
  return {
    id: "cairo-seat",
    type: "seat",
    status: "published",
    area_place_id: "osm:123",
    area_name: "Nasr City",
    city: "Cairo",
    country_code: "EG",
    event_date: "2027-03-10",
    time_zone: "Africa/Cairo",
    start_at: "2027-03-10T15:00:00.000Z",
    end_at: "2027-03-10T17:00:00.000Z",
    published_capacity: 4,
    available_quantity: 4,
    host_public_code: "SF-TEST",
    host_score: null,
    host_review_count: 0,
    audience: "everyone",
    host_gender: null,
    household_details: null,
    description: "Welcome to iftar.",
    food_details: null,
    dietary_details: null,
    allergens: null,
    table_name: null,
    table_description: null,
    public_place_name: null,
    latitude: null,
    longitude: null,
    expected_walk_in_count: null,
    service_status: null,
    ...overrides,
  };
}

test("discovery area and nearby filters never cross country boundaries", () => {
  const cairo = listing({});
  const nearbyCairo = listing({ id: "nearby-cairo", area_name: "Heliopolis", area_place_id: "osm:456" });
  const us = listing({
    id: "washington",
    area_name: "Georgetown",
    city: "Washington",
    country_code: "US",
    area_place_id: "google:dc",
  });
  const area = {
    placeId: "osm:123",
    areaName: "Nasr City",
    city: "Cairo",
    countryCode: "EG",
    label: "Nasr City, Cairo, Egypt",
    latitude: 30.05,
    longitude: 31.25,
  };
  const centers = new Map([
    ["nearby-cairo", { lat: 30.1, lng: 31.3 }],
    ["washington", { lat: 38.9, lng: -77.04 }],
  ]);

  assert.deepEqual(
    filterMarketplaceListings([cairo, nearbyCairo, us], {
      kind: "all",
      eventDate: "",
      area,
      includeNearby: false,
    }).map((item) => item.id),
    ["cairo-seat"],
  );
  assert.deepEqual(
    filterMarketplaceListings([cairo, nearbyCairo, us], {
      kind: "all",
      eventDate: "",
      area,
      includeNearby: true,
      centers,
    }).map((item) => item.id),
    ["cairo-seat", "nearby-cairo"],
  );
  assert.deepEqual(
    filterMarketplaceListings([cairo, nearbyCairo, us], {
      kind: "all",
      eventDate: "",
      area: { ...area, placeId: "manual:EG:cairo:nasr-city", latitude: undefined, longitude: undefined },
      includeNearby: true,
      centers,
    }).map((item) => item.id),
    ["cairo-seat"],
  );
  assert.equal(formatDistanceFromSelectedArea(3.26, "en"), "~3.3 km from selected area");
  assert.match(formatDistanceFromSelectedArea(3.26, "ar"), /كم من المنطقة المحددة/);
});

test("discovery applies shared type/date filters and removes ended Rahman tables", () => {
  const rahman = listing({
    id: "rahman",
    type: "rahman",
    table_name: "Community Iftar",
    service_status: "serving",
    expected_walk_in_count: 80,
  });
  const ended = listing({
    id: "ended",
    type: "rahman",
    service_status: "ended",
  });
  const result = filterMarketplaceListings([listing({}), rahman, ended], {
    kind: "rahman",
    eventDate: "2027-03-10",
    area: null,
    includeNearby: false,
  });
  assert.deepEqual(result.map((item) => item.id), ["rahman"]);
  assert.equal(distanceBetweenKm({ lat: 30, lng: 31 }, { lat: 30, lng: 31 }), 0);
});
