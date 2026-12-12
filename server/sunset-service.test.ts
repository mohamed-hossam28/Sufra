import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  calculateLocalSunsetTime,
  resolveLocalSunsetTime,
} from "./sunset-service";

test("calculates local sunset for an event date and time zone", () => {
  const cairoWinterSunset = calculateLocalSunsetTime(
    "2026-12-12",
    30.04,
    31.24,
    "Africa/Cairo",
  );
  const [hours, minutes] = cairoWinterSunset.split(":").map(Number);
  const totalMinutes = hours * 60 + minutes;
  assert.ok(totalMinutes >= 16 * 60 + 30);
  assert.ok(totalMinutes <= 17 * 60 + 30);
});

test("rejects a date with no local sunset", () => {
  assert.throws(
    () => calculateLocalSunsetTime("2026-06-21", 89, 0, "Europe/Oslo"),
    /Sunset is not available/,
  );
});

test("geocodes a neighborhood and calculates sunset from rounded coordinates", async () => {
  let requestedUrl = "";
  const uniqueCity = `Sunset Test ${randomUUID()}`;
  const mockFetch: typeof fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify([{ lat: "30.04445", lon: "31.23567" }]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await resolveLocalSunsetTime(
    {
      areaName: "Moqattam",
      city: uniqueCity,
      countryCode: "EG",
      eventDate: "2026-12-12",
      timeZone: "Africa/Cairo",
    },
    mockFetch,
  );

  assert.ok(requestedUrl.includes("q=Moqattam%2C+Sunset+Test"));
  assert.ok(requestedUrl.includes("countrycodes=eg"));
  assert.match(result, /^\d{2}:\d{2}$/);
});
