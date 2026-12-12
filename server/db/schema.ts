import {
  check,
  pgTable,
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
