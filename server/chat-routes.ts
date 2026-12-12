import { Router, type Request, type Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { getVerifiedAccount, type AccountRouteDependencies } from "./account-routes";
import {
  ChatError,
  getReservationChatDetail,
  listNotifications,
  listReservationChats,
  markAllRequestNotificationsRead,
  markChatRead,
  markNotificationRead,
  processTimedEvents,
  sendChatMessage,
  shareChatLocation,
} from "./chat-service";

interface ChatDependencies extends AccountRouteDependencies {
  pool: Pool;
}

const sendMessageSchema = z.object({
  clientSendId: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
}).strict();

const markReadSchema = z.object({
  lastReadMessageId: z.string().uuid().optional().nullable(),
}).strict();

const shareLocationSchema = z.object({
  label: z.string().trim().min(1).max(240),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  note: z.string().trim().max(500).optional(),
  confirmed: z.boolean(),
}).strict();

const uuidParamSchema = z.string().uuid();

async function accountForRequest(
  dependencies: ChatDependencies,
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

function sendChatError(error: unknown, response: Response): void {
  if (error instanceof ChatError) {
    response.status(error.status).json({ code: error.code, error: error.message });
    return;
  }
  console.error("Chat request failed", error instanceof Error ? error.message : "unknown error");
  response.status(500).json({
    code: "chat_request_failed",
    error: "We could not complete this chat action. Please try again.",
  });
}

export function createChatsRouter(dependencies: ChatDependencies) {
  const router = Router();

  router.get("/", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const chats = await listReservationChats(dependencies.pool, account.account.id);
      response.set("Cache-Control", "no-store").json({ chats });
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.get("/:chatId", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidParamSchema.safeParse(request.params.chatId).success) {
        return response.status(404).json({ code: "chat_not_found", error: "Reservation chat not found." });
      }
      const detail = await getReservationChatDetail(
        dependencies.pool,
        account.account.id,
        request.params.chatId,
      );
      response.set("Cache-Control", "no-store").json(detail);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.post("/:chatId/messages", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidParamSchema.safeParse(request.params.chatId).success) {
        return response.status(404).json({ code: "chat_not_found", error: "Reservation chat not found." });
      }
      const parsed = sendMessageSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_input",
          error: "Enter a message between 1 and 2000 characters.",
        });
      }
      const result = await sendChatMessage(
        dependencies.pool,
        account.account.id,
        request.params.chatId,
        parsed.data,
      );
      response.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.post("/:chatId/read", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidParamSchema.safeParse(request.params.chatId).success) {
        return response.status(404).json({ code: "chat_not_found", error: "Reservation chat not found." });
      }
      const parsed = markReadSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_input",
          error: "Invalid read position.",
        });
      }
      const result = await markChatRead(
        dependencies.pool,
        account.account.id,
        request.params.chatId,
        parsed.data.lastReadMessageId ?? null,
      );
      response.json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.post("/:chatId/location", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidParamSchema.safeParse(request.params.chatId).success) {
        return response.status(404).json({ code: "chat_not_found", error: "Reservation chat not found." });
      }
      const parsed = shareLocationSchema.safeParse(request.body);
      if (!parsed.success) {
        return response.status(400).json({
          code: "invalid_input",
          error: "Provide a valid address, map pin, arrival time, and confirmation.",
        });
      }
      const result = await shareChatLocation(
        dependencies.pool,
        account.account.id,
        request.params.chatId,
        parsed.data,
      );
      response.status(201).json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  return router;
}

export function createNotificationsRouter(dependencies: ChatDependencies) {
  const router = Router();
  let lastSweepAt = 0;

  router.get("/", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const now = Date.now();
      if (now - lastSweepAt >= 15_000) {
        lastSweepAt = now;
        await processTimedEvents(dependencies.pool).catch(() => undefined);
      }
      const result = await listNotifications(dependencies.pool, account.account.id);
      response.set("Cache-Control", "no-store").json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.post("/read-all-requests", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      const result = await markAllRequestNotificationsRead(dependencies.pool, account.account.id);
      response.json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  router.post("/:notificationId/read", async (request, response) => {
    try {
      const account = await accountForRequest(dependencies, request, response);
      if (!account) return;
      if (!uuidParamSchema.safeParse(request.params.notificationId).success) {
        return response.status(404).json({ code: "notification_not_found", error: "Notification not found." });
      }
      const result = await markNotificationRead(
        dependencies.pool,
        account.account.id,
        request.params.notificationId,
      );
      response.json(result);
    } catch (error) {
      sendChatError(error, response);
    }
  });

  return router;
}
