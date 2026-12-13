import express from "express";
import type { Request } from "express";
import { clerkMiddleware, getAuth } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { createServer as createViteServer } from "vite";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import { createAccountRouter, getClerkIdentity } from "./account-routes";
import { createChatsRouter, createNotificationsRouter } from "./chat-routes";
import { processTimedEvents } from "./chat-service";
import { pool } from "./db";
import {
  createRatingsRouter,
  createReportsRouter,
  createReviewRouter,
} from "./enforcement-routes";
import { createBookingsRouter, createListingsRouter } from "./marketplace-routes";

const app = express();
const httpServer = createServer(app);

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(express.json({ limit: "32kb" }));
app.get("/api/health", async (_request, response) => {
  let database: "connected" | "unavailable" = "unavailable";
  try {
    await pool.query("select 1");
    database = "connected";
  } catch {
    database = "unavailable";
  }
  response
    .set("Cache-Control", "no-store")
    .status(200)
    .json({ status: "ok", service: "sufra", database });
});

app.use(
  clerkMiddleware((request) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(request) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

const accountDependencies = {
  pool,
  sessionSecret: process.env.SESSION_SECRET,
  getUserId: (request: Request) => getAuth(request).userId,
  getIdentity: getClerkIdentity,
};
app.use("/api/account", createAccountRouter(accountDependencies));
app.use("/api/listings", createListingsRouter(accountDependencies));
app.use("/api/bookings", createBookingsRouter(accountDependencies));
app.use("/api/chats", createChatsRouter(accountDependencies));
app.use("/api/notifications", createNotificationsRouter(accountDependencies));
app.use("/api/ratings", createRatingsRouter(accountDependencies));
app.use("/api/reports", createReportsRouter(accountDependencies));
app.use("/api/review", createReviewRouter(accountDependencies));

app.use("/api", (_request, response) => {
  response.status(404).json({ code: "not_found", error: "API route not found." });
});

if (process.env.NODE_ENV === "production") {
  const publicDir = resolve(process.cwd(), "dist/public");
  app.use(express.static(publicDir));
  app.get(/.*/, (_request, response) => {
    response.sendFile(resolve(publicDir, "index.html"));
  });
} else {
  const vite = await createViteServer({
    configFile: resolve(process.cwd(), "vite.config.ts"),
    server: {
      middlewareMode: { server: httpServer },
      allowedHosts: true,
    },
    appType: "custom",
  });
  app.use(vite.middlewares);
  app.use(async (request, response, next) => {
    if (!request.accepts("html")) return next();
    try {
      const template = await vite.transformIndexHtml(
        request.originalUrl,
        await import("node:fs/promises").then(({ readFile }) =>
          readFile(resolve(process.cwd(), "index.html"), "utf-8"),
        ),
      );
      response.status(200).type("html").send(template);
    } catch (error) {
      vite.ssrFixStacktrace(error as Error);
      next(error);
    }
  });
}

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error("Request failed", error instanceof Error ? error.message : "unknown error");
  response.status(500).json({ code: "internal_error", error: "The request could not be completed." });
});

const port = Number(process.env.PORT || 5000);
httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Sufra listening on port ${port}`);
});

void processTimedEvents(pool).catch((error) => {
  console.error("Initial timed event sweep failed", error instanceof Error ? error.message : "unknown error");
});
const timedEventInterval = setInterval(() => {
  void processTimedEvents(pool).catch((error) => {
    console.error("Timed event sweep failed", error instanceof Error ? error.message : "unknown error");
  });
}, 30_000);

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    clearInterval(timedEventInterval);
    httpServer.close(() => {
      void pool.end().finally(() => process.exit(0));
    });
  });
}
