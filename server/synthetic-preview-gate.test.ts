import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import express from "express";
import { after, test } from "node:test";
import { createSyntheticPreviewGate } from "./middlewares/syntheticPreviewGate";

const servers: Server[] = [];

after(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        ),
    ),
  );
});

async function createPreviewTestServer(enabled: boolean): Promise<string> {
  const app = express();
  app.use(createSyntheticPreviewGate(enabled));
  app.use((_request, response) => response.json({ ok: true }));

  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

test("production synthetic preview blocks booking and chat writes but keeps browsing available", async () => {
  const baseUrl = await createPreviewTestServer(true);

  for (const [path, method] of [
    ["/api/listings/seats", "POST"],
    ["/api/listings/listing-id", "PATCH"],
    ["/api/listings/listing-id/bookings", "POST"],
    ["/api/bookings/booking-id/accept", "POST"],
    ["/api/chats/chat-id/messages", "POST"],
    ["/api/chats/chat-id/messages", "PATCH"],
    ["/api/chats/chat-id/location", "POST"],
  ] as const) {
    const response = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(response.status, 503, `${method} ${path} should be blocked`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = (await response.json()) as { code: string; error: string };
    assert.equal(body.code, "synthetic_preview_only");
    assert.match(body.error, /read-only/);
    assert.match(body.error, /للعرض فقط/);
  }

  for (const [path, method] of [
    ["/api/listings", "GET"],
    ["/api/bookings/mine", "GET"],
    ["/api/chats/chat-id", "GET"],
    ["/api/chats/chat-id/read", "POST"],
    ["/api/listings/resolve-location", "POST"],
  ] as const) {
    const response = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(response.status, 200, `${method} ${path} should remain available`);
  }
});

test("development preview keeps booking and chat writes available", async () => {
  const baseUrl = await createPreviewTestServer(false);
  const response = await fetch(`${baseUrl}/api/listings/listing-id/bookings`, {
    method: "POST",
  });
  assert.equal(response.status, 200);
});
