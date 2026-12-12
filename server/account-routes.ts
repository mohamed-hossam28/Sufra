import { Router, type Request, type RequestHandler } from "express";
import { clerkClient } from "@clerk/express";
import { z } from "zod";
import type { Pool } from "pg";
import {
  AccountRecoveryRequiredError,
  ensureAccountForIdentity,
  participationBlockReason,
  requestAccessReview,
  toAccountProfile,
  type AccountRow,
} from "./account-service";

export interface ClerkIdentity {
  clerkUserId: string;
  primaryEmail: string | null;
  emailVerified: boolean;
}

export interface AccountRouteDependencies {
  pool: Pick<Pool, "query">;
  sessionSecret: string | undefined;
  getUserId: (request: Request) => string | null;
  getIdentity: (clerkUserId: string) => Promise<ClerkIdentity>;
}

const profileInputSchema = z.object({
  adultConfirmed: z.literal(true),
  gender: z.enum(["woman", "man", "another"]),
  profileStatus: z.enum(["student", "worker", "other"]),
});

export async function getClerkIdentity(clerkUserId: string): Promise<ClerkIdentity> {
  const user = await clerkClient.users.getUser(clerkUserId);
  const primaryEmail = user.emailAddresses.find(
    (email) => email.id === user.primaryEmailAddressId,
  );

  return {
    clerkUserId: user.id,
    primaryEmail: primaryEmail?.emailAddress ?? null,
    emailVerified: primaryEmail?.verification?.status === "verified",
  };
}

function publicState(account: AccountRow) {
  const profile = toAccountProfile(account);
  const state = account.account_status === "stopped"
    ? "stopped"
    : profile.profileComplete
      ? "ready"
      : "profile_incomplete";
  return { state, account: profile } as const;
}

export async function getVerifiedAccount(
  dependencies: AccountRouteDependencies,
  userId: string,
): Promise<{ identity: ClerkIdentity; account: AccountRow } | null> {
  if (!dependencies.sessionSecret) {
    throw new Error("SESSION_SECRET is not configured.");
  }

  const identity = await dependencies.getIdentity(userId);
  if (!identity.emailVerified || !identity.primaryEmail) return null;
  const account = await ensureAccountForIdentity(
    dependencies.pool,
    {
      clerkUserId: identity.clerkUserId,
      verifiedEmail: identity.primaryEmail,
    },
    dependencies.sessionSecret,
  );
  return { identity, account };
}

function replyWithError(error: unknown, response: Parameters<RequestHandler>[1]): void {
  if (error instanceof AccountRecoveryRequiredError) {
    response.status(409).json({
      code: error.code,
      error: "This email is associated with an existing Sufra account. Sign in with its original method or recover that account.",
    });
    return;
  }

  response.status(500).json({
    code: "account_request_failed",
    error: "We could not load your Sufra account. Please try again.",
  });
}

export function createAccountRouter(dependencies: AccountRouteDependencies) {
  const router = Router();

  router.get("/me", async (request, response) => {
    try {
      const userId = dependencies.getUserId(request);
      if (!userId) {
        response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
        return;
      }

      const result = await getVerifiedAccount(dependencies, userId);
      if (!result) {
        response.json({ state: "unverified" });
        return;
      }
      response.json(publicState(result.account));
    } catch (error) {
      replyWithError(error, response);
    }
  });

  router.put("/profile", async (request, response) => {
    try {
      const userId = dependencies.getUserId(request);
      if (!userId) {
        response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
        return;
      }

      const parsed = profileInputSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({
          code: "invalid_profile",
          error: "Confirm that you are 18 or older and complete each profile field.",
        });
        return;
      }

      const result = await getVerifiedAccount(dependencies, userId);
      if (!result) {
        response.status(403).json({
          code: "email_unverified",
          error: "Verify your email before completing your participant profile.",
        });
        return;
      }
      const genderIsLocked = Boolean(
        result.account.adult_confirmed_at &&
        result.account.gender &&
        result.account.profile_status,
      );
      const updated = await dependencies.pool.query<AccountRow>(
        `update accounts
         set gender = $2,
             profile_status = $3,
             adult_confirmed_at = coalesce(adult_confirmed_at, now())
         where id = $1
         returning *`,
        [
          result.account.id,
          genderIsLocked ? result.account.gender : parsed.data.gender,
          parsed.data.profileStatus,
        ],
      );
      if (!updated.rows[0]) throw new Error("Account profile update returned no row.");
      response.json(publicState(updated.rows[0]));
    } catch (error) {
      replyWithError(error, response);
    }
  });

  router.post("/access-review", async (request, response) => {
    try {
      const userId = dependencies.getUserId(request);
      if (!userId) {
        response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
        return;
      }

      const result = await getVerifiedAccount(dependencies, userId);
      if (!result) {
        response.status(403).json({
          code: "email_unverified",
          error: "Verify your email before requesting an access review.",
        });
        return;
      }
      if (result.account.account_status !== "stopped") {
        response.status(409).json({
          code: "account_not_paused",
          error: "An access review is available only for paused accounts.",
        });
        return;
      }

      await requestAccessReview(dependencies.pool, result.account.id);
      response.status(202).json({
        received: true,
        message: "Your access review request has been received.",
      });
    } catch (error) {
      replyWithError(error, response);
    }
  });

  router.get("/participation-check", async (request, response) => {
    try {
      const userId = dependencies.getUserId(request);
      if (!userId) {
        response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
        return;
      }

      const result = await getVerifiedAccount(dependencies, userId);
      if (!result) {
        response.json({ allowed: false, reason: "email_unverified" });
        return;
      }

      const reason = participationBlockReason({
        emailVerified: result.identity.emailVerified,
        accountStatus: result.account.account_status,
        profileComplete: Boolean(
          result.account.adult_confirmed_at &&
          result.account.gender &&
          result.account.profile_status,
        ),
      });
      response.json({ allowed: reason === null, reason });
    } catch (error) {
      replyWithError(error, response);
    }
  });

  return router;
}

export function createParticipationGuard(
  dependencies: AccountRouteDependencies,
): RequestHandler {
  return async (request, response, next) => {
    try {
      const userId = dependencies.getUserId(request);
      if (!userId) {
        response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
        return;
      }

      const result = await getVerifiedAccount(dependencies, userId);
      if (!result) {
        response.status(403).json({ code: "email_unverified", error: "Verify your email first." });
        return;
      }

      const reason = participationBlockReason({
        emailVerified: result.identity.emailVerified,
        accountStatus: result.account.account_status,
        profileComplete: Boolean(
          result.account.adult_confirmed_at &&
          result.account.gender &&
          result.account.profile_status,
        ),
      });
      if (reason) {
        response.status(403).json({
          code: reason,
          error: "Complete the required account steps before participating.",
        });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
