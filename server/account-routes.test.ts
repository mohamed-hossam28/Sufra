import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import type { Pool } from "pg";
import { createAccountRouter } from "./account-routes";
import { createVerifiedEmailKey, type AccountRow } from "./account-service";

const testSecret = "api-test-only-secret";
const testEmail = "person@example.test";

function account(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    id: "account-1",
    clerk_user_id: "user-1",
    verified_email_key: createVerifiedEmailKey(testEmail, testSecret),
    public_code: "#746281",
    role: "participant",
    account_status: "active",
    gender: null,
    profile_status: null,
    adult_confirmed_at: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

class TestPool {
  row: AccountRow | null = null;
  insertCount = 0;
  accessReviewAccountIds: unknown[] = [];

  async query<T>(query: string, values: unknown[] = []): Promise<{ rows: T[] }> {
    const normalized = query.trim().toLowerCase();
    if (normalized.startsWith("insert into access_review_requests")) {
      this.accessReviewAccountIds.push(values[0]);
      return { rows: [] };
    }
    if (normalized.startsWith("select * from accounts where clerk_user_id")) {
      return { rows: (this.row?.clerk_user_id === values[0] ? [this.row] : []) as T[] };
    }
    if (normalized.startsWith("select * from accounts where verified_email_key")) {
      return { rows: (this.row?.verified_email_key === values[0] ? [this.row] : []) as T[] };
    }
    if (normalized.startsWith("insert into accounts")) {
      this.insertCount += 1;
      if (this.row) return { rows: [] };
      this.row = account({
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
    throw new Error(`Unexpected query in TestPool: ${query}`);
  }
}

interface TestApp {
  server: Server;
  url: string;
}

async function startTestApp(
  pool: TestPool,
  identity: {
    clerkUserId: string;
    primaryEmail: string | null;
    emailVerified: boolean;
  },
): Promise<TestApp> {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/account",
    createAccountRouter({
      pool: pool as unknown as Pick<Pool, "query">,
      sessionSecret: testSecret,
      getUserId: (request) => request.header("x-test-user") ?? null,
      getIdentity: async () => identity,
    }),
  );
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not open a TCP port.");
  }
  return { server, url: `http://127.0.0.1:${address.port}` };
}

async function stopTestApp(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

const servers: Server[] = [];
after(async () => {
  await Promise.all(servers.map(stopTestApp));
});

before(() => {
  servers.length = 0;
});

test("returns 401 for account access without a Clerk session", async () => {
  const app = await startTestApp(new TestPool(), {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/me`);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "sign_in_required");
});

test("does not create an account before the primary email is verified", async () => {
  const pool = new TestPool();
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: false,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/me`, {
    headers: { "x-test-user": "user-1" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { state: "unverified" });
  assert.equal(pool.row, null);
});

test("keeps one Sufra public code when the same Clerk identity returns", async () => {
  const pool = new TestPool();
  const app = await startTestApp(pool, {
    clerkUserId: "linked-user",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const first = await fetch(`${app.url}/api/account/me`, {
    headers: { "x-test-user": "linked-user" },
  });
  const firstBody = await first.json();
  const second = await fetch(`${app.url}/api/account/me`, {
    headers: { "x-test-user": "linked-user" },
  });
  const secondBody = await second.json();

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(firstBody.account.publicCode, secondBody.account.publicCode);
  assert.equal(pool.insertCount, 1);
});

test("requires recovery when a distinct Clerk identity claims an existing email", async () => {
  const pool = new TestPool();
  pool.row = account({ account_status: "stopped" });
  const app = await startTestApp(pool, {
    clerkUserId: "different-user",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/me`, {
    headers: { "x-test-user": "different-user" },
  });
  const body = await response.json();
  assert.equal(response.status, 409);
  assert.equal(body.code, "account_recovery_required");
  assert.equal(pool.insertCount, 0);
  assert.equal(pool.row?.account_status, "stopped");
  assert.equal(pool.row?.public_code, "#746281");
});

test("rejects incomplete profile input and reports profile readiness", async () => {
  const pool = new TestPool();
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const invalid = await fetch(`${app.url}/api/account/profile`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-test-user": "user-1",
    },
    body: JSON.stringify({
      adultConfirmed: false,
      gender: "woman",
      profileStatus: "student",
    }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(pool.row, null);

  const invalidValues = await fetch(`${app.url}/api/account/profile`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-test-user": "user-1",
    },
    body: JSON.stringify({
      adultConfirmed: true,
      gender: "prefer-not-to-say",
      profileStatus: "student",
    }),
  });
  assert.equal(invalidValues.status, 400);
  assert.equal(pool.row, null);

  const saved = await fetch(`${app.url}/api/account/profile`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-test-user": "user-1",
    },
    body: JSON.stringify({
      adultConfirmed: true,
      gender: "woman",
      profileStatus: "student",
    }),
  });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.equal(body.state, "ready");
  assert.equal(body.account.profileComplete, true);
  assert.equal(body.account.publicCode, (pool.row as AccountRow | null)?.public_code);
  assert.equal(body.account.accountStatus, "active");
  assert.equal(JSON.stringify(body).includes(testEmail), false);

  const eligibility = await fetch(`${app.url}/api/account/participation-check`, {
    headers: { "x-test-user": "user-1" },
  });
  assert.deepEqual(await eligibility.json(), { allowed: true, reason: null });
});

test("keeps a paused member's saved gender while updating other profile details", async () => {
  const pool = new TestPool();
  pool.row = account({
    account_status: "stopped",
    gender: "another",
    profile_status: "student",
    adult_confirmed_at: new Date("2026-02-01T00:00:00.000Z"),
  });
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/profile`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-test-user": "user-1",
    },
    body: JSON.stringify({
      adultConfirmed: true,
      gender: "woman",
      profileStatus: "worker",
    }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.state, "stopped");
  assert.equal(body.account.publicCode, "#746281");
  assert.equal(body.account.accountStatus, "stopped");
  assert.equal(body.account.gender, "another");
  assert.equal(body.account.profileStatus, "worker");
  assert.equal(pool.row?.public_code, "#746281");
  assert.equal(pool.row?.account_status, "stopped");
  assert.equal(pool.row?.gender, "another");
});

test("stopped accounts cannot use participant eligibility", async () => {
  const pool = new TestPool();
  pool.row = account({
    account_status: "stopped",
    gender: "woman",
    profile_status: "student",
    adult_confirmed_at: new Date(),
  });
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/participation-check`, {
    headers: { "x-test-user": "user-1" },
  });
  assert.deepEqual(await response.json(), {
    allowed: false,
    reason: "account_stopped",
  });
});

test("paused accounts can submit an access review without receiving account details", async () => {
  const pool = new TestPool();
  pool.row = account({ account_status: "stopped" });
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/access-review`, {
    method: "POST",
    headers: { "x-test-user": "user-1" },
  });
  const body = await response.json();

  assert.equal(response.status, 202);
  assert.deepEqual(body, {
    received: true,
    message: "Your access review request has been received.",
  });
  assert.deepEqual(pool.accessReviewAccountIds, ["account-1"]);
  assert.equal(JSON.stringify(body).includes(testEmail), false);
  assert.equal(JSON.stringify(body).includes("#746281"), false);
});

test("active accounts cannot submit a paused-account access review", async () => {
  const pool = new TestPool();
  pool.row = account({ account_status: "active" });
  const app = await startTestApp(pool, {
    clerkUserId: "user-1",
    primaryEmail: testEmail,
    emailVerified: true,
  });
  servers.push(app.server);

  const response = await fetch(`${app.url}/api/account/access-review`, {
    method: "POST",
    headers: { "x-test-user": "user-1" },
  });

  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "account_not_paused");
  assert.deepEqual(pool.accessReviewAccountIds, []);
});
