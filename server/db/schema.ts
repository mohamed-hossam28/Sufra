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
    reactivatedAt: timestamp("reactivated_at", {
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
      "accounts_role_check",
      sql`${table.role} in ('participant', 'reviewer', 'admin')`,
    ),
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
    hiddenReason: text("hidden_reason"),
    hiddenAt: timestamp("hidden_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check("listing_registry_type_check", sql`${table.type} in ('seat', 'meal', 'rahman')`),
    check(
      "listing_registry_status_check",
      sql`${table.status} in ('published', 'cancelled', 'hidden')`,
    ),
    check(
      "listing_registry_hidden_reason_check",
      sql`${table.hiddenReason} is null or ${table.hiddenReason} in ('account_stop', 'reviewer_hide')`,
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

export const volunteerRoles = pgTable(
  "volunteer_roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => rahmanTables.listingId, { onDelete: "cascade" }),
    title: text("title").notNull(),
    duties: text("duties").notNull(),
    shiftStart: time("shift_start").notNull(),
    shiftEnd: time("shift_end").notNull(),
    slotCapacity: integer("slot_capacity").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("volunteer_roles_capacity_check", sql`${table.slotCapacity} between 1 and 100`),
    check("volunteer_roles_shift_order_check", sql`${table.shiftEnd} > ${table.shiftStart}`),
    check("volunteer_roles_status_check", sql`${table.status} in ('open', 'closed')`),
    check("volunteer_roles_title_check", sql`length(trim(${table.title})) between 1 and 100`),
    check("volunteer_roles_duties_check", sql`length(trim(${table.duties})) between 1 and 1000`),
    index("volunteer_roles_listing_idx").on(table.listingId, table.shiftStart, table.createdAt),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listingRegistry.id),
    volunteerRoleId: uuid("volunteer_role_id").references(() => volunteerRoles.id, {
      onDelete: "set null",
    }),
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
    index("bookings_volunteer_role_idx").on(table.volunteerRoleId, table.status, table.expiresAt),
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

export const reservationChats = pgTable(
  "reservation_chats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    hostAccountId: uuid("host_account_id")
      .notNull()
      .references(() => accounts.id),
    guestAccountId: uuid("guest_account_id")
      .notNull()
      .references(() => accounts.id),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("reservation_chats_one_per_booking").on(table.bookingId),
    index("reservation_chats_host_idx").on(table.hostAccountId, table.updatedAt),
    index("reservation_chats_guest_idx").on(table.guestAccountId, table.updatedAt),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => reservationChats.id, { onDelete: "cascade" }),
    senderAccountId: uuid("sender_account_id")
      .notNull()
      .references(() => accounts.id),
    clientSendId: text("client_send_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("chat_messages_idempotent_send").on(
      table.chatId,
      table.senderAccountId,
      table.clientSendId,
    ),
    index("chat_messages_thread_idx").on(table.chatId, table.createdAt, table.id),
    check("chat_messages_body_check", sql`length(trim(${table.body})) between 1 and 2000`),
    check(
      "chat_messages_client_send_id_check",
      sql`length(trim(${table.clientSendId})) between 1 and 120`,
    ),
  ],
);

export const chatReadPositions = pgTable(
  "chat_read_positions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => reservationChats.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    lastReadMessageId: uuid("last_read_message_id").references(() => chatMessages.id, {
      onDelete: "set null",
    }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("chat_read_positions_per_account").on(table.chatId, table.accountId),
  ],
);

export const chatLocationVersions = pgTable(
  "chat_location_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => reservationChats.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    sharedByAccountId: uuid("shared_by_account_id")
      .notNull()
      .references(() => accounts.id),
    versionNumber: integer("version_number").notNull(),
    label: text("label").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    arrivalTime: time("arrival_time").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("chat_location_versions_per_chat_version").on(table.chatId, table.versionNumber),
    index("chat_location_versions_booking_idx").on(table.bookingId, table.versionNumber),
    check("chat_location_versions_version_check", sql`${table.versionNumber} >= 1`),
    check("chat_location_versions_lat_check", sql`${table.latitude} between -90 and 90`),
    check("chat_location_versions_lng_check", sql`${table.longitude} between -180 and 180`),
    check("chat_location_versions_label_check", sql`length(trim(${table.label})) between 1 and 240`),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipientAccountId: uuid("recipient_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    eventKey: text("event_key").notNull(),
    category: text("category").notNull(),
    eventType: text("event_type").notNull(),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "cascade" }),
    chatId: uuid("chat_id").references(() => reservationChats.id, { onDelete: "cascade" }),
    actorPublicCode: text("actor_public_code"),
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("notifications_once_per_recipient_event").on(
      table.recipientAccountId,
      table.eventKey,
    ),
    index("notifications_recipient_idx").on(
      table.recipientAccountId,
      table.readAt,
      table.createdAt,
    ),
    check("notifications_category_check", sql`${table.category} in ('request', 'message')`),
    check(
      "notifications_event_type_check",
      sql`${table.eventType} in (
        'booking_requested',
        'booking_counteroffered',
        'counteroffer_accepted',
        'counteroffer_declined',
        'booking_approved',
        'booking_declined',
        'booking_withdrawn',
        'booking_expired',
        'booking_cancelled',
        'booking_cancelled_account_stop',
        'chat_message',
        'location_shared',
        'location_corrected',
        'rating_available'
      )`,
    ),
  ],
);

export const ratings = pgTable(
  "ratings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    raterAccountId: uuid("rater_account_id")
      .notNull()
      .references(() => accounts.id),
    ratedAccountId: uuid("rated_account_id")
      .notNull()
      .references(() => accounts.id),
    score: integer("score").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ratings_once_per_booking_rater").on(
      table.bookingId,
      table.raterAccountId,
    ),
    index("ratings_rated_account_idx").on(table.ratedAccountId, table.createdAt),
    check("ratings_score_check", sql`${table.score} between 1 and 5`),
    check(
      "ratings_distinct_participants_check",
      sql`${table.raterAccountId} <> ${table.ratedAccountId}`,
    ),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterAccountId: uuid("reporter_account_id")
      .notNull()
      .references(() => accounts.id),
    reportedAccountId: uuid("reported_account_id")
      .notNull()
      .references(() => accounts.id),
    targetType: text("target_type").notNull(),
    listingId: uuid("listing_id").references(() => listingRegistry.id, {
      onDelete: "set null",
    }),
    chatId: uuid("chat_id").references(() => reservationChats.id, {
      onDelete: "set null",
    }),
    locationVersionId: uuid("location_version_id").references(
      () => chatLocationVersions.id,
      { onDelete: "set null" },
    ),
    reason: text("reason").notNull(),
    note: text("note").notNull().default(""),
    evidenceSnapshot: jsonb("evidence_snapshot").notNull().default({}),
    status: text("status").notNull().default("open"),
    resolvedByAccountId: uuid("resolved_by_account_id").references(() => accounts.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("reports_status_created_idx").on(table.status, table.createdAt),
    index("reports_reported_account_idx").on(table.reportedAccountId, table.createdAt),
    check(
      "reports_target_type_check",
      sql`${table.targetType} in ('listing', 'chat', 'location_card')`,
    ),
    check(
      "reports_status_check",
      sql`${table.status} in ('open', 'dismissed', 'actioned')`,
    ),
    check("reports_reason_check", sql`length(trim(${table.reason})) between 1 and 80`),
    check("reports_note_check", sql`length(${table.note}) <= 1000`),
  ],
);

export const enforcementAuditLogs = pgTable(
  "enforcement_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorType: text("actor_type").notNull(),
    actorAccountId: uuid("actor_account_id").references(() => accounts.id),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    reportId: uuid("report_id").references(() => reports.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    priorState: jsonb("prior_state").notNull().default({}),
    resultingState: jsonb("resulting_state").notNull().default({}),
    evidence: jsonb("evidence").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("enforcement_audit_logs_created_idx").on(table.createdAt),
    index("enforcement_audit_logs_target_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt,
    ),
    check(
      "enforcement_audit_logs_actor_type_check",
      sql`${table.actorType} in ('system', 'reviewer', 'admin')`,
    ),
    check(
      "enforcement_audit_logs_action_check",
      sql`${table.action} in (
        'report_dismissed',
        'listing_hidden',
        'account_stopped_auto',
        'account_stopped_reviewer',
        'account_reactivated',
        'reviewer_role_granted',
        'reviewer_role_revoked'
      )`,
    ),
    check(
      "enforcement_audit_logs_target_type_check",
      sql`${table.targetType} in ('report', 'listing', 'account')`,
    ),
  ],
);
