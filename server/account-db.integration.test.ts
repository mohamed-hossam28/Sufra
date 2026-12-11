import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { pool } from "./db";
import {
  createVerifiedEmailKey,
  ensureAccountForIdentity,
} from "./account-service";

test("PostgreSQL creates a stable account without storing the email itself", async () => {
  const clerkUserId = `integration-test-${randomUUID()}`;
  const verifiedEmail = `${randomUUID()}@example.test`;
  const sessionSecret = process.env.SESSION_SECRET;
  assert.ok(sessionSecret, "SESSION_SECRET must be available for the integration test.");

  try {
    const first = await ensureAccountForIdentity(
      pool,
      { clerkUserId, verifiedEmail },
      sessionSecret,
    );
    const second = await ensureAccountForIdentity(
      pool,
      { clerkUserId, verifiedEmail },
      sessionSecret,
    );
    const stored = await pool.query<{ verified_email_key: string }>(
      "select verified_email_key from accounts where clerk_user_id = $1",
      [clerkUserId],
    );

    assert.equal(first.id, second.id);
    assert.equal(first.public_code, second.public_code);
    assert.equal(stored.rows[0]?.verified_email_key, createVerifiedEmailKey(verifiedEmail, sessionSecret));
    assert.notEqual(stored.rows[0]?.verified_email_key, verifiedEmail);
  } finally {
    await pool.query("delete from accounts where clerk_user_id = $1", [clerkUserId]);
  }
});
