import type { RequestHandler } from "express";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const ALLOWED_LOCATION_LOOKUPS = new Set([
  "/api/listings/resolve-location",
  "/api/listings/resolve-exact-location",
  "/api/listings/geocode-exact-address",
]);

export function isSyntheticPreviewInteraction(method: string, originalUrl: string): boolean {
  const normalizedMethod = method.toUpperCase();
  if (!WRITE_METHODS.has(normalizedMethod)) return false;

  const path = originalUrl.split("?", 1)[0].replace(/\/+$/, "");
  if (/^\/api\/bookings(?:\/|$)/i.test(path)) return true;
  if (/^\/api\/chats\/[^/]+\/(?:messages|location)$/i.test(path)) return true;
  if (/^\/api\/listings(?:\/|$)/i.test(path)) {
    return !(normalizedMethod === "POST" && ALLOWED_LOCATION_LOOKUPS.has(path));
  }
  return false;
}

export function createSyntheticPreviewGate(enabled: boolean): RequestHandler {
  return (request, response, next) => {
    if (!enabled || !isSyntheticPreviewInteraction(request.method, request.originalUrl)) {
      return next();
    }

    response
      .set("Cache-Control", "no-store")
      .status(503)
      .json({
        code: "synthetic_preview_only",
        error:
          "This public demo is read-only; user-created offers, bookings, and private chats are disabled. " +
          "هذه النسخة العامة للعرض فقط؛ إنشاء العروض والحجوزات والمحادثات الخاصة متوقف.",
      });
  };
}
