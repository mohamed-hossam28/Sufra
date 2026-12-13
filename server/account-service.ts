import { createHmac, randomInt } from "node:crypto";
import type { Pool } from "pg";
import type {
  AccountProfile,
  Gender,
  ProfileStatus,
} from "../src/lib/account";

export interface VerifiedIdentity {
  clerkUserId: string;
  verifiedEmail: string;
}

export interface AccountRow {
  id: string;
  clerk_user_id: string;
  verified_email_key: string;
  public_code: string;
  role: string;
  account_status: "active" | "stopped";
  gender: Gender | null;
  profile_status: ProfileStatus | null;
  adult_confirmed_at: Date | null;
  created_at: Date;
}

export class AccountRecoveryRequiredError extends Error {
  readonly code = "account_recovery_required";

  constructor() {
    super("This verified email is already associated with a Sufra account.");
    this.name = "AccountRecoveryRequiredError";
  }
}

export function normalizeVerifiedEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error("Clerk did not provide a valid verified email address.");
  }
  return normalized;
}

export function createVerifiedEmailKey(email: string, sessionSecret: string): string {
  if (!sessionSecret) {
    throw new Error("SESSION_SECRET must be configured to protect verified email associations.");
  }

  return createHmac("sha256", sessionSecret)
    .update(normalizeVerifiedEmail(email))
    .digest("hex");
}

function newPublicCode(): string {
  return `#${randomInt(100_000, 1_000_000)}`;
}

export function toAccountProfile(account: AccountRow): AccountProfile {
  const role =
    account.role === "admin" || account.role === "reviewer"
      ? account.role
      : "participant";
  return {
    publicCode: account.public_code,
    role,
    accountStatus: account.account_status,
    profileComplete: Boolean(
      account.adult_confirmed_at && account.gender && account.profile_status,
    ),
    gender: account.gender,
    profileStatus: account.profile_status,
  };
}

export async function ensureAccountForIdentity(
  pool: Pick<Pool, "query">,
  identity: VerifiedIdentity,
  sessionSecret: string,
): Promise<AccountRow> {
  const verifiedEmailKey = createVerifiedEmailKey(
    identity.verifiedEmail,
    sessionSecret,
  );

  const byClerkId = await pool.query<AccountRow>(
    "select * from accounts where clerk_user_id = $1 limit 1",
    [identity.clerkUserId],
  );
  if (byClerkId.rows[0]) {
    if (byClerkId.rows[0].verified_email_key !== verifiedEmailKey) {
      throw new AccountRecoveryRequiredError();
    }
    return byClerkId.rows[0];
  }

  const byEmail = await pool.query<AccountRow>(
    "select * from accounts where verified_email_key = $1 limit 1",
    [verifiedEmailKey],
  );
  if (byEmail.rows[0]) {
    throw new AccountRecoveryRequiredError();
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const inserted = await pool.query<AccountRow>(
      `insert into accounts (clerk_user_id, verified_email_key, public_code)
       values ($1, $2, $3)
       on conflict do nothing
       returning *`,
      [identity.clerkUserId, verifiedEmailKey, newPublicCode()],
    );
    if (inserted.rows[0]) return inserted.rows[0];

    const afterConflictByClerkId = await pool.query<AccountRow>(
      "select * from accounts where clerk_user_id = $1 limit 1",
      [identity.clerkUserId],
    );
    if (afterConflictByClerkId.rows[0]) {
      if (afterConflictByClerkId.rows[0].verified_email_key !== verifiedEmailKey) {
        throw new AccountRecoveryRequiredError();
      }
      return afterConflictByClerkId.rows[0];
    }

    const afterConflictByEmail = await pool.query<AccountRow>(
      "select * from accounts where verified_email_key = $1 limit 1",
      [verifiedEmailKey],
    );
    if (afterConflictByEmail.rows[0]) {
      throw new AccountRecoveryRequiredError();
    }
  }

  throw new Error("Could not assign a unique public account code.");
}

export async function requestAccessReview(
  pool: Pick<Pool, "query">,
  accountId: string,
): Promise<void> {
  await pool.query(
    `insert into access_review_requests (account_id)
     values ($1)
     on conflict (account_id) where status = 'pending'
     do update set requested_at = now()`,
    [accountId],
  );
}

export type ParticipationBlockReason =
  | "email_unverified"
  | "account_stopped"
  | "profile_incomplete";

export function participationBlockReason(input: {
  emailVerified: boolean;
  accountStatus: "active" | "stopped";
  profileComplete: boolean;
}): ParticipationBlockReason | null {
  if (!input.emailVerified) return "email_unverified";
  if (input.accountStatus === "stopped") return "account_stopped";
  if (!input.profileComplete) return "profile_incomplete";
  return null;
}
