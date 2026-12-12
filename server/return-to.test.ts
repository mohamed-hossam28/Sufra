import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseEmailSignInMethod,
  extractClerkErrorMessage,
  needsSecondFactorVerification,
  pickSecondFactorStrategy,
} from "../src/lib/email-sign-in";
import {
  clearReturnTo,
  getReturnTo,
  isPasswordSetupAuthPath,
  rememberReturnTo,
  resolveAuthDestination,
  resolvePasswordSetupDestination,
  resolvePasswordSetupReturn,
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

test("uses passwords only for password-enabled sign-in methods", () => {
  assert.equal(chooseEmailSignInMethod(["password", "email_link"]), "password");
  assert.equal(chooseEmailSignInMethod(["email_link"]), "email_link");
  assert.equal(chooseEmailSignInMethod(["oauth_google"]), "unavailable");
});

test("treats both second-factor and device-trust statuses as requiring verification", () => {
  assert.equal(needsSecondFactorVerification("needs_second_factor"), true);
  assert.equal(needsSecondFactorVerification("needs_client_trust"), true);
  assert.equal(needsSecondFactorVerification("complete"), false);
  assert.equal(needsSecondFactorVerification("needs_new_password"), false);
  assert.equal(pickSecondFactorStrategy(["email_code", "totp"]), "email_code");
  assert.equal(pickSecondFactorStrategy(["passkey"]), null);
});

test("extracts detailed Clerk error messages before falling back", () => {
  assert.equal(
    extractClerkErrorMessage({ longMessage: "Password is incorrect.", message: "Invalid" }, "Fallback"),
    "Password is incorrect.",
  );
  assert.equal(
    extractClerkErrorMessage({ errors: [{ longMessage: "Too many attempts." }] }, "Fallback"),
    "Too many attempts.",
  );
  assert.equal(extractClerkErrorMessage({}, "Fallback"), "Fallback");
});

test("accepts same-origin return paths and rejects external destinations", () => {
  assert.equal(safeReturnTo("/account/security?tab=password#methods", origin), "/account/security?tab=password#methods");
  assert.equal(safeReturnTo("https://attacker.example/path", origin), "/overview");
  assert.equal(safeReturnTo("//attacker.example/path", origin), "/overview");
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
  assert.deepEqual(resolved, { destination: "/overview", shouldRemember: true });
  if (resolved.shouldRemember) {
    rememberReturnTo(storage, resolved.destination, origin, 200);
  }
  assert.equal(getReturnTo(null, storage, origin, 201), "/overview");
});

test("sign-up returns to the overview page regardless of its incoming return path", () => {
  assert.deepEqual(resolveSignUpDestination(), {
    destination: "/overview",
    shouldRemember: true,
  });
});

test("email verification and password recovery return passwordless users to security", () => {
  const storage = new MemoryStorage();
  const recovery = resolvePasswordSetupDestination(null, storage, origin, 100);

  assert.deepEqual(recovery, {
    destination: "/account/security",
    shouldRemember: true,
  });
  assert.equal(
    resolvePasswordSetupDestination("/overview", storage, origin, 100).destination,
    "/account/security",
  );
  assert.equal(
    resolvePasswordSetupDestination("/account", storage, origin, 100).destination,
    "/account/security",
  );
  assert.equal(
    resolvePasswordSetupDestination("/profile", storage, origin, 100).destination,
    "/profile",
  );
  assert.equal(isPasswordSetupAuthPath("/sign-in/verify-email-address"), true);
  assert.equal(isPasswordSetupAuthPath("/sign-in/factor-one"), true);
  assert.equal(isPasswordSetupAuthPath("/sign-in/forgot-password"), true);
  assert.equal(isPasswordSetupAuthPath("/sign-in/sso-callback"), false);
  assert.equal(
    resolvePasswordSetupReturn("/account/security", false),
    "/account/security",
  );
  assert.equal(
    resolvePasswordSetupReturn("/account/security", true),
    "/overview",
  );
  assert.equal(
    resolvePasswordSetupReturn("/overview", false, "/account/security"),
    "/account/security",
  );
  assert.equal(
    resolvePasswordSetupReturn("/overview", true, "/account/security"),
    "/overview",
  );
  assert.equal(resolvePasswordSetupReturn("/profile", false), "/profile");
});

test("uses an explicit safe return path instead of a stored destination", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  assert.equal(getReturnTo("https://attacker.example", storage, origin, 200), "/overview");
});

test("expires and clears stale pending destinations", () => {
  const storage = new MemoryStorage();
  rememberReturnTo(storage, "/account/security", origin, 100);

  assert.equal(getReturnTo(null, storage, origin, 3_600_101), "/overview");
  clearReturnTo(storage);
  assert.equal(storage.getItem("sufra.pendingReturnTo"), null);
});
