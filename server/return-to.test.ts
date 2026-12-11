import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearReturnTo,
  getReturnTo,
  rememberReturnTo,
  resolveAuthDestination,
  resolveSignUpDestination,
  safeReturnTo,
  type ReturnToStorage,
} from "../src/lib/return-to";

class MemoryStorage implements ReturnToStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const origin = "https://sufra.example";

test("accepts same-origin return paths and rejects external destinations", () => {
  assert.equal(safeReturnTo("/account/security?tab=password#methods", origin), "/account/security?tab=password#methods");
  assert.equal(safeReturnTo("https://attacker.example/path", origin), "/account");
  assert.equal(safeReturnTo("//attacker.example/path", origin), "/account");
});

test("restores a pending local destination after the query string is lost", () => {
  const storage = new MemoryStorage();
  const requested = "/account/security?tab=password";

  assert.equal(rememberReturnTo(storage, requested, origin, 100), requested);
  assert.equal(getReturnTo(null, storage, origin, 200), requested);
});

test("stores the final destination when a profile route wraps it", () => {
  const storage = new MemoryStorage();
  const wrapped = "/profile?returnTo=%2Faccount%2Fsecurity";

  assert.equal(rememberReturnTo(storage, wrapped, origin, 100), "/account/security");
  assert.equal(getReturnTo(null, storage, origin, 200), "/account/security");
});

test("does not overwrite the saved destination on Clerk verification subroutes", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  assert.deepEqual(
    resolveAuthDestination(null, false, storage, origin, 200),
    { destination: "/account/security", shouldRemember: false },
  );
  assert.equal(getReturnTo(null, storage, origin, 200), "/account/security");
});

test("a new auth flow without a return path replaces stale intent with the default", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  const resolved = resolveAuthDestination(null, true, storage, origin, 200);
  assert.deepEqual(resolved, { destination: "/account", shouldRemember: true });
  if (resolved.shouldRemember) {
    rememberReturnTo(storage, resolved.destination, origin, 200);
  }
  assert.equal(getReturnTo(null, storage, origin, 201), "/account");
});

test("sign-up returns to the account overview regardless of its incoming return path", () => {
  assert.deepEqual(resolveSignUpDestination(), {
    destination: "/account",
    shouldRemember: true,
  });
});

test("uses an explicit safe return path instead of a stored destination", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  assert.equal(getReturnTo("https://attacker.example", storage, origin, 200), "/account");
});

test("expires and clears stale pending destinations", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  assert.equal(getReturnTo(null, storage, origin, 3_600_101), "/account");
  clearReturnTo(storage);
  assert.equal(storage.getItem("sufra.pendingReturnTo"), null);
});
