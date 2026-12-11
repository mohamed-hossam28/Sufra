import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRecoveryRequiredError,
  createVerifiedEmailKey,
  ensureAccountForIdentity,
  normalizeVerifiedEmail,
  participationBlockReason,
  toAccountProfile,
  type AccountRow,
} from "./account-service";
import type { Pool } from "pg";

const sessionSecret = "unit-test-only-secret";
const email = "person@example.test";

function makeAccount(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    id: "account-1",
    clerk_user_id: "user-1",
    verified_email_key: createVerifiedEmailKey(email, sessionSecret),
    public_code: "#482193",
    role: "participant",
    account_status: "active",
    gender: null,
    profile_status: null,
    adult_confirmed_at: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

class MemoryPool {
  row: AccountRow | null = null;
  insertCount = 0;

  async query<T>(query: string, values: unknown[] = []): Promise<{ rows: T[] }> {
    const normalized = query.trim().toLowerCase();
    if (normalized.startsWith("select * from accounts where clerk_user_id")) {
      return { rows: (this.row?.clerk_user_id === values[0] ? [this.row] : []) as T[] };
    }
    if (normalized.startsWith("select * from accounts where verified_email_key")) {
      return { rows: (this.row?.verified_email_key === values[0] ? [this.row] : []) as T[] };
    }
    if (normalized.startsWith("insert into accounts")) {
      this.insertCount += 1;
      if (this.row) return { rows: [] };
      this.row = makeAccount({
        clerk_user_id: String(values[0]),
        verified_email_key: String(values[1]),
        public_code: String(values[2]),
      });
      return { rows: [this.row] as T[] };
    }
    if (normalized.startsWith("update accounts")) {
      if (!this.row || this.row.id !== values[0]) return { rows: [] };
      this.row = {
        ...this.row,
        gender: values[1] as AccountRow["gender"],
        profile_status: values[2] as AccountRow["profile_status"],
        adult_confirmed_at: this.row.adult_confirmed_at ?? new Date(),
      };
      return { rows: [this.row] as T[] };
    }
    throw new Error(`Unexpected query in MemoryPool: ${query}`);
  }
}

test("normalizes email before deriving a non-reversible stable association key", () => {
  assert.equal(normalizeVerifiedEmail("  PERSON@Example.Test "), email);
  assert.equal(
    createVerifiedEmailKey("PERSON@example.test", sessionSecret),
    createVerifiedEmailKey(email, sessionSecret),
  );
  assert.notEqual(createVerifiedEmailKey(email, sessionSecret), email);
  assert.throws(() => createVerifiedEmailKey(email, ""), /SESSION_SECRET/);
});

test("creates one stable account for repeated requests from the same Clerk identity", async () => {
  const memory = new MemoryPool();
  const pool = memory as unknown as Pick<Pool, "query">;
  const identity = { clerkUserId: "user-1", verifiedEmail: email };

  const first = await ensureAccountForIdentity(pool, identity, sessionSecret);
  const second = await ensureAccountForIdentity(pool, identity, sessionSecret);

  assert.equal(first.public_code, second.public_code);
  assert.equal(memory.insertCount, 1);
});

test("requires recovery instead of merging a distinct Clerk identity by email", async () => {
  const memory = new MemoryPool();
  memory.row = makeAccount();
  const pool = memory as unknown as Pick<Pool, "query">;

  await assert.rejects(
    ensureAccountForIdentity(
      pool,
      { clerkUserId: "different-clerk-user", verifiedEmail: email },
      sessionSecret,
    ),
    AccountRecoveryRequiredError,
  );
  assert.equal(memory.row.account_status, "active");
  assert.equal(memory.row.public_code, "#482193");
});

test("keeps the verified email fixed for an existing Clerk identity", async () => {
  const memory = new MemoryPool();
  memory.row = makeAccount();
  const pool = memory as unknown as Pick<Pool, "query">;

  await assert.rejects(
    ensureAccountForIdentity(
      pool,
      { clerkUserId: "user-1", verifiedEmail: "new@example.test" },
      sessionSecret,
    ),
    AccountRecoveryRequiredError,
  );
});

test("account API projection excludes internal and private identity fields", () => {
  const profile = toAccountProfile(
    makeAccount({
      gender: "woman",
      profile_status: "student",
      adult_confirmed_at: new Date(),
    }),
  );
  const serialized = JSON.stringify(profile);

  assert.equal(profile.profileComplete, true);
  assert.equal(profile.publicCode, "#482193");
  assert.equal(serialized.includes("person@example.test"), false);
  assert.equal(serialized.includes("verified_email_key"), false);
  assert.equal(serialized.includes("clerk_user_id"), false);
});

test("requires verified email, active status, and a complete profile to participate", () => {
  assert.equal(
    participationBlockReason({
      emailVerified: false,
      accountStatus: "active",
      profileComplete: true,
    }),
    "email_unverified",
  );
  assert.equal(
    participationBlockReason({
      emailVerified: true,
      accountStatus: "stopped",
      profileComplete: true,
    }),
    "account_stopped",
  );
  assert.equal(
    participationBlockReason({
      emailVerified: true,
      accountStatus: "active",
      profileComplete: false,
    }),
    "profile_incomplete",
  );
  assert.equal(
    participationBlockReason({
      emailVerified: true,
      accountStatus: "active",
      profileComplete: true,
    }),
    null,
  );
});
