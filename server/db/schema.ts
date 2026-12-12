import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  time,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    verifiedEmailKey: text("verified_email_key").notNull(),
    publicCode: text("public_code").notNull(),
    role: text("role").notNull().default("participant"),
    accountStatus: text("account_status").notNull().default("active"),
    gender: text("gender"),
    profileStatus: text("profile_status"),
    adultConfirmedAt: timestamp("adult_confirmed_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("accounts_clerk_user_id_unique").on(table.clerkUserId),
    uniqueIndex("accounts_verified_email_key_unique").on(table.verifiedEmailKey),
    uniqueIndex("accounts_public_code_unique").on(table.publicCode),
    check(
      "accounts_account_status_check",
      sql`${table.accountStatus} in ('active', 'stopped')`,
    ),
    check(
      "accounts_gender_check",
      sql`${table.gender} is null or ${table.gender} in ('woman', 'man', 'another')`,
    ),
    check(
      "accounts_profile_status_check",
      sql`${table.profileStatus} is null or ${table.profileStatus} in ('student', 'worker', 'other')`,
    ),
  ],
);

export const accessReviewRequests = pgTable(
  "access_review_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    reviewedAt: timestamp("reviewed_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    uniqueIndex("access_review_requests_one_pending_per_account")
      .on(table.accountId)
      .where(sql`${table.status} = 'pending'`),
    check(
      "access_review_requests_status_check",
      sql`${table.status} in ('pending', 'reviewed', 'declined')`,
    ),
  ],
);

export const listingRegistry = pgTable(
  "listing_registry",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerAccountId: uuid("owner_account_id")
      .notNull()
      .references(() => accounts.id),
    type: text("type").notNull(),
    status: text("status").notNull().default("published"),
    areaPlaceId: text("area_place_id").notNull(),
    areaName: text("area_name").notNull(),
    city: text("city").notNull(),
    countryCode: text("country_code").notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    timeZone: text("time_zone").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check("listing_registry_type_check", sql`${table.type} in ('seat', 'meal', 'rahman')`),
    check(
      "listing_registry_status_check",
      sql`${table.status} in ('published', 'cancelled', 'hidden')`,
    ),
    check("listing_registry_country_code_check", sql`${table.countryCode} ~ '^[A-Z]{2}$'`),
    index("listing_registry_owner_idx").on(table.ownerAccountId, table.createdAt),
    index("listing_registry_discovery_idx").on(table.status, table.eventDate, table.type),
  ],
);

export const seatOffers = pgTable(
  "seat_offers",
  {
    listingId: uuid("listing_id")
      .primaryKey()
      .references(() => listingRegistry.id, { onDelete: "cascade" }),
    capacity: integer("capacity").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    audience: text("audience").notNull(),
    hostGender: text("host_gender").notNull(),
    householdDetails: text("household_details").notNull(),
    description: text("description").notNull(),
  },
  (table) => [
    check("seat_offers_capacity_check", sql`${table.capacity} between 1 and 30`),
    check(
      "seat_offers_audience_check",
      sql`${table.audience} in ('everyone', 'families', 'women', 'men')`,
    ),
    check(
      "seat_offers_host_gender_check",
      sql`${table.hostGender} in ('woman', 'man', 'another')`,
    ),
    check("seat_offers_time_order_check", sql`${table.endTime} > ${table.startTime}`),
  ],
);

export const mealOffers = pgTable(
  "meal_offers",
  {
    listingId: uuid("listing_id")
      .primaryKey()
      .references(() => listingRegistry.id, { onDelete: "cascade" }),
    capacity: integer("capacity").notNull(),
    pickupStart: time("pickup_start").notNull(),
    pickupEnd: time("pickup_end").notNull(),
    foodDetails: text("food_details").notNull(),
    dietaryDetails: text("dietary_details").notNull().default(""),
    allergens: text("allergens").notNull().default(""),
  },
  (table) => [
    check("meal_offers_capacity_check", sql`${table.capacity} between 1 and 100`),
    check("meal_offers_time_order_check", sql`${table.pickupEnd} > ${table.pickupStart}`),
  ],
);

export const rahmanTables = pgTable(
  "rahman_tables",
  {
    listingId: uuid("listing_id")
      .primaryKey()
      .references(() => listingRegistry.id, { onDelete: "cascade" }),
    tableName: text("table_name").notNull(),
    description: text("description").notNull(),
    placeName: text("place_name").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    expectedWalkInCount: integer("expected_walk_in_count").notNull(),
    servingStart: time("serving_start").notNull(),
    servingEnd: time("serving_end").notNull(),
    serviceStatus: text("service_status").notNull().default("serving"),
  },
  (table) => [
    check("rahman_tables_walk_in_count_check", sql`${table.expectedWalkInCount} between 1 and 10000`),
    check("rahman_tables_latitude_check", sql`${table.latitude} between -90 and 90`),
    check("rahman_tables_longitude_check", sql`${table.longitude} between -180 and 180`),
    check("rahman_tables_schedule_check", sql`${table.servingEnd} > ${table.servingStart}`),
    check("rahman_tables_service_status_check", sql`${table.serviceStatus} in ('serving', 'full')`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listingRegistry.id),
    requesterAccountId: uuid("requester_account_id")
      .notNull()
      .references(() => accounts.id),
    status: text("status").notNull().default("pending"),
    requestedQuantity: integer("requested_quantity").notNull(),
    heldQuantity: integer("held_quantity").notNull(),
    counterofferQuantity: integer("counteroffer_quantity"),
    groupAdults: integer("group_adults").notNull().default(1),
    groupChildren: integer("group_children").notNull().default(0),
    requestNote: text("request_note").notNull().default(""),
    requestedAt: timestamp("requested_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    cutoffAt: timestamp("cutoff_at", { withTimezone: true, mode: "date" }).notNull(),
    startAt: timestamp("start_at", { withTimezone: true, mode: "date" }).notNull(),
    ratingEligibleAt: timestamp("rating_eligible_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true, mode: "date" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
    cancelledByAccountId: uuid("cancelled_by_account_id").references(() => accounts.id),
    lateCancelled: boolean("late_cancelled").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "bookings_status_check",
      sql`${table.status} in ('pending', 'counteroffered', 'confirmed', 'declined', 'withdrawn', 'expired', 'cancelled')`,
    ),
    check(
      "bookings_quantity_check",
      sql`${table.requestedQuantity} > 0 and ${table.heldQuantity} >= 0`,
    ),
    check(
      "bookings_group_size_check",
      sql`${table.groupAdults} >= 1 and ${table.groupChildren} >= 0`,
    ),
    uniqueIndex("bookings_one_open_per_requester_listing")
      .on(table.requesterAccountId, table.listingId)
      .where(sql`${table.status} in ('pending', 'counteroffered', 'confirmed')`),
    index("bookings_requester_idx").on(table.requesterAccountId, table.requestedAt),
    index("bookings_listing_idx").on(table.listingId, table.status, table.expiresAt),
    index("bookings_host_inbox_idx").on(table.listingId, table.status, table.requestedAt),
  ],
);

export const bookingEvents = pgTable(
  "booking_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    actorAccountId: uuid("actor_account_id").references(() => accounts.id),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("booking_events_once_per_booking_type").on(table.bookingId, table.eventType),
  ],
);
