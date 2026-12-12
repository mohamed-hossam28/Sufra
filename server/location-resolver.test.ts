import assert from "node:assert/strict";
import test from "node:test";
import {
  extractApproximateLocation,
  resolveApproximateLocation,
  roundApproximateCoordinate,
} from "./location-resolver";

test("roundApproximateCoordinate rounds to 2 decimal places (~1.1 km)", () => {
  assert.equal(roundApproximateCoordinate(30.01389), 30.01);
  assert.equal(roundApproximateCoordinate(31.28912), 31.29);
});

test("extractApproximateLocation picks neighborhood, city, country code, and OSM place ID", () => {
  const result = extractApproximateLocation(
    {
      osm_type: "relation",
      osm_id: 98765,
      address: {
        suburb: "Moqattam",
        city: "Cairo",
        country_code: "eg",
      },
    },
    30.01,
    31.29,
  );
  assert.deepEqual(result, {
    areaName: "Moqattam",
    city: "Cairo",
    countryCode: "EG",
    areaPlaceId: "osm:relation:98765",
  });
});

test("resolveApproximateLocation sends rounded coordinates and zoom=14", async () => {
  let requestedUrl = "";
  const mockFetch: typeof fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        osm_type: "node",
        osm_id: 42,
        address: {
          neighbourhood: "Maadi",
          city: "Cairo",
          country_code: "eg",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await resolveApproximateLocation(30.01389, 31.28912, "en", mockFetch);
  assert.ok(requestedUrl.includes("lat=30.01"));
  assert.ok(requestedUrl.includes("lon=31.29"));
  assert.ok(requestedUrl.includes("zoom=14"));
  assert.deepEqual(result, {
    areaName: "Maadi",
    city: "Cairo",
    countryCode: "EG",
    areaPlaceId: "osm:node:42",
  });
});
