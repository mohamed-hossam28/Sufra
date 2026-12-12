import assert from "node:assert/strict";
import test from "node:test";
import {
  extractApproximateLocation,
  extractExactLocation,
  geocodeExactAddress,
  resolveApproximateLocation,
  resolveExactLocation,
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

test("extractExactLocation extracts street, city, region, country, and exact coordinates", () => {
  const result = extractExactLocation(
    {
      osm_type: "way",
      osm_id: 55511,
      display_name: "14 Abbas El-Akkad Street, Nasr City, Cairo, Cairo Governorate, Egypt",
      address: {
        house_number: "14",
        road: "Abbas El-Akkad Street",
        suburb: "Nasr City",
        city: "Cairo",
        state: "Cairo Governorate",
        country: "Egypt",
        country_code: "eg",
      },
    },
    30.06142,
    31.34381,
  );
  assert.deepEqual(result, {
    streetAddress: "14 Abbas El-Akkad Street",
    areaName: "Nasr City",
    city: "Cairo",
    region: "Cairo Governorate",
    country: "Egypt",
    countryCode: "EG",
    areaPlaceId: "osm:way:55511",
    displayName: "14 Abbas El-Akkad Street, Nasr City, Cairo, Cairo Governorate, Egypt",
    latitude: 30.06142,
    longitude: 31.34381,
  });
});

test("resolveExactLocation sends exact coordinates and zoom=18", async () => {
  let requestedUrl = "";
  const mockFetch: typeof fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        osm_type: "way",
        osm_id: 101,
        address: {
          road: "El-Tahrir Street",
          suburb: "Dokki",
          city: "Giza",
          state: "Giza Governorate",
          country: "Egypt",
          country_code: "eg",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await resolveExactLocation(30.03812, 31.21145, "en", mockFetch);
  assert.ok(requestedUrl.includes("lat=30.03812"));
  assert.ok(requestedUrl.includes("lon=31.21145"));
  assert.ok(requestedUrl.includes("zoom=18"));
  assert.equal(result?.streetAddress, "El-Tahrir Street");
  assert.equal(result?.city, "Giza");
  assert.equal(result?.region, "Giza Governorate");
  assert.equal(result?.country, "Egypt");
});

test("geocodeExactAddress resolves manual street, city, region, and country to exact coordinates", async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify([
        {
          osm_type: "node",
          osm_id: 777,
          lat: "30.0614",
          lon: "31.3438",
          display_name: "Abbas El-Akkad Street, Nasr City, Cairo, Egypt",
          address: {
            road: "Abbas El-Akkad Street",
            suburb: "Nasr City",
            city: "Cairo",
            state: "Cairo Governorate",
            country: "Egypt",
            country_code: "eg",
          },
        },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  const result = await geocodeExactAddress(
    {
      streetAddress: "Abbas El-Akkad Street",
      city: "Cairo",
      region: "Cairo Governorate",
      country: "Egypt",
      language: "en",
    },
    mockFetch,
  );
  assert.equal(result?.latitude, 30.0614);
  assert.equal(result?.longitude, 31.3438);
  assert.equal(result?.countryCode, "EG");
  assert.equal(result?.areaName, "Nasr City");
});
