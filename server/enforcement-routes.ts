import { Router, type Request, type Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { getVerifiedAccount, type AccountRouteDependencies } from "./account-routes";
import {
  createReport,
  dismissReportByReviewer,
  EnforcementError,
  hideListingByReviewer,
  listAccountsForAdmin,
  listAuditLogsForReviewer,
  listReportsForReviewer,
  reactivateAccountByReviewer,
  setReviewerRoleByAdmin,
  stopAccountByReviewer,
  submitBookingRating,
  type ReportStatus,
} from "./enforcement-service";

interface EnforcementDependencies extends AccountRouteDependencies {
  pool: Pool;
}

const uuidSchema = z.string().uuid();

const ratingInputSchema = z.object({
  score: z.number().int().min(1).max(5),
}).strict();

const createReportSchema = z.object({
  targetType: z.enum(["listing", "chat", "location_card"]),
  listingId: z.string().uuid().optional(),
  chatId: z.string().uuid().optional(),
  locationVersionId: z.string().uuid().optional(),
  reason: z.string().trim().min(1).max(80),
  note: z.string().trim().max(1000).optional(),
}).strict();

const reasonWithReportSchema = z.object({
  reason: z.string().trim().min(1).max(500),
  reportId: z.string().uuid().optional(),
}).strict();

const dismissReportSchema = z.object({
  reason: z.string().trim().min(1).max(500),
}).strict();

const setReviewerRoleSchema = z.object({
  grant: z.boolean(),
  reason: z.string().trim().min(1).max(500),
}).strict();

async function accountForRequest(
  dependencies: EnforcementDependencies,
  request: Request,
  response: Response,
) {
  const userId = dependencies.getUserId(request);
  if (!userId) {
    response.status(401).json({ code: "sign_in_required", error: "Sign in to continue." });
    return null;
  }
  const account = await getVerifiedAccount(dependencies, userId);
  if (!account) {
    response.status(403).json({ code: "email_unverified", error: "Verify your email to continue." });
    return null;
  }
  return account;
}

function sendEnforcementError(error: unknown, response: Response): void {
  if (error instanceof EnforcementError) {
    response.status(error.status).json({ code: error.code, error: error.message });
    return;
  }
  console.error(
    "Enforcement request failed",
    error instanceof Error ? error.message : "unknown error",
  );
  response.status(500).json({
    code: "enforcement_request_failed",
    error: "We could not complete this request. Please try again.",
  });
}

export function createRatingsRouter(dependencies: EnforcementDependencies) {
  const router = Router();

  router.post("/:bookingId", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.bookingId).success) {
        return response.status(404).json({ code: "booking_not_found", error: "Booking not found." });
      }
      const parsed = ratingInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_score",
          error: "Choose a whole-star rating from 1 to 5.",
        });
      }
      const result = await submitBookingRating(
        dependencies.pool,
        account.account.id,
        request.params.bookingId,
        parsed.data.score,
      );
      response.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  return router;
}

export function createReportsRouter(dependencies: EnforcementDependencies) {
  const router = Router();

  router.post("/", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const parsed = createReportSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_report",
          error: "Provide a valid report target, reason, and optional note.",
        });
      }
      const result = await createReport(dependencies.pool, account.account.id, parsed.data);
      response.status(201).json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  return router;
}

export function createReviewRouter(dependencies: EnforcementDependencies) {
  const router = Router();

  router.get("/reports", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const rawStatus = typeof request.query.status === "string" ? request.query.status : undefined;
      const statusFilter: ReportStatus | undefined =
        rawStatus === "open" || rawStatus === "dismissed" || rawStatus === "actioned"
          ? rawStatus
          : undefined;
      const reports = await listReportsForReviewer(
        dependencies.pool,
        account.account.id,
        statusFilter,
      );
      response.set("Cache-Control", "no-store").json({ reports });
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.post("/reports/:reportId/dismiss", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.reportId).success) {
        return response.status(404).json({ code: "report_not_found", error: "Report not found." });
      }
      const parsed = dismissReportSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "reason_required",
          error: "Provide a reason for dismissing this report.",
        });
      }
      const result = await dismissReportByReviewer(
        dependencies.pool,
        account.account.id,
        request.params.reportId,
        parsed.data.reason,
      );
      response.json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.post("/listings/:listingId/hide", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.listingId).success) {
        return response.status(404).json({ code: "listing_not_found", error: "Listing not found." });
      }
      const parsed = reasonWithReportSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "reason_required",
          error: "Provide a reason for hiding this listing.",
        });
      }
      const result = await hideListingByReviewer(
        dependencies.pool,
        account.account.id,
        request.params.listingId,
        parsed.data,
      );
      response.json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.post("/accounts/:accountId/stop", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.accountId).success) {
        return response.status(404).json({ code: "account_not_found", error: "Account not found." });
      }
      const parsed = reasonWithReportSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "reason_required",
          error: "Provide a reason for stopping this account.",
        });
      }
      const result = await stopAccountByReviewer(
        dependencies.pool,
        account.account.id,
        request.params.accountId,
        parsed.data,
      );
      response.json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.post("/accounts/:accountId/reactivate", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.accountId).success) {
        return response.status(404).json({ code: "account_not_found", error: "Account not found." });
      }
      const parsed = reasonWithReportSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "reason_required",
          error: "Provide a reason for reactivating this account.",
        });
      }
      const result = await reactivateAccountByReviewer(
        dependencies.pool,
        account.account.id,
        request.params.accountId,
        parsed.data,
      );
      response.json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.get("/audit-logs", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const limit = Number(request.query.limit ?? 100);
      const logs = await listAuditLogsForReviewer(
        dependencies.pool,
        account.account.id,
        Number.isFinite(limit) ? limit : 100,
      );
      response.set("Cache-Control", "no-store").json({ logs });
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.get("/admin/accounts", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const accounts = await listAccountsForAdmin(dependencies.pool, account.account.id);
      response.set("Cache-Control", "no-store").json({ accounts });
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  router.post("/admin/accounts/:accountId/reviewer", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidSchema.safeParse(request.params.accountId).success) {
        return response.status(404).json({ code: "account_not_found", error: "Account not found." });
      }
      const parsed = setReviewerRoleSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_input",
          error: "Provide grant (boolean) and a reason.",
        });
      }
      const result = await setReviewerRoleByAdmin(
        dependencies.pool,
        account.account.id,
        request.params.accountId,
        parsed.data,
      );
      response.json(result);
    } catch (error) {
      sendEnforcementError(error, response);
    }
  });

  return router;
}
