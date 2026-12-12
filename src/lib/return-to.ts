const PENDING_RETURN_TO_KEY = "sufra.pendingReturnTo";
const PENDING_RETURN_TO_TTL_MS = 60 * 60 * 1000;

export type ReturnToStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface StoredReturnTo {
  path: string;
  savedAt: number;
}

export function safeReturnTo(
  candidate: string | null | undefined,
  origin: string,
  fallback = "/overview",
): string {
  if (
    !candidate ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.startsWith("/\\")
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(candidate, origin);
    if (parsed.origin !== origin || parsed.pathname.startsWith("//")) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function rememberReturnTo(
  storage: ReturnToStorage,
  candidate: string,
  origin: string,
  now = Date.now(),
): string {
  let path = safeReturnTo(candidate, origin);
  const parsed = new URL(path, origin);
  const nestedDestination = parsed.pathname === "/profile"
    ? parsed.searchParams.get("returnTo")
    : null;
  if (nestedDestination) path = safeReturnTo(nestedDestination, origin);
  storage.setItem(PENDING_RETURN_TO_KEY, JSON.stringify({ path, savedAt: now }));
  return path;
}

export function getReturnTo(
  candidate: string | null | undefined,
  storage: ReturnToStorage,
  origin: string,
  now = Date.now(),
): string {
  if (candidate !== null && candidate !== undefined) {
    return safeReturnTo(candidate, origin);
  }

  const storedValue = storage.getItem(PENDING_RETURN_TO_KEY);
  if (!storedValue) return "/overview";

  try {
    const stored = JSON.parse(storedValue) as Partial<StoredReturnTo>;
    if (
      typeof stored.path !== "string" ||
      typeof stored.savedAt !== "number" ||
      now - stored.savedAt < 0 ||
      now - stored.savedAt > PENDING_RETURN_TO_TTL_MS
    ) {
      storage.removeItem(PENDING_RETURN_TO_KEY);
      return "/overview";
    }

    return safeReturnTo(stored.path, origin);
  } catch {
    storage.removeItem(PENDING_RETURN_TO_KEY);
    return "/overview";
  }
}

export function resolveAuthDestination(
  candidate: string | null | undefined,
  isAuthRoot: boolean,
  storage: ReturnToStorage,
  origin: string,
  now = Date.now(),
): { destination: string; shouldRemember: boolean } {
  if (candidate !== null && candidate !== undefined) {
    return {
      destination: safeReturnTo(candidate, origin),
      shouldRemember: true,
    };
  }

  if (isAuthRoot) {
    return { destination: "/overview", shouldRemember: true };
  }

  return {
    destination: getReturnTo(null, storage, origin, now),
    shouldRemember: false,
  };
}

export function isPasswordSetupAuthPath(pathname: string): boolean {
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/$/, "");
  return /^\/sign-in\/(?:forgot-password|verify[^/]*|factor-one|email-link)(?:\/|$)/.test(path);
}

export function resolvePasswordSetupDestination(
  candidate: string | null | undefined,
  storage: ReturnToStorage,
  origin: string,
  now = Date.now(),
): { destination: string; shouldRemember: boolean } {
  const requested = candidate ? safeReturnTo(candidate, origin) : null;
  const destination = !requested || requested === "/overview" || requested === "/account"
    ? "/account/security"
    : requested;
  return resolveAuthDestination(
    destination,
    false,
    storage,
    origin,
    now,
  );
}

export function resolvePasswordSetupReturn(
  destination: string,
  passwordEnabled: boolean,
  pendingDestination?: string,
): string {
  const path = destination.split(/[?#]/, 1)[0];
  const pendingPath = pendingDestination?.split(/[?#]/, 1)[0];
  const setupIsPending = pendingPath === "/account/security";
  const resolved = !passwordEnabled && setupIsPending && (path === "/overview" || path === "/account") && pendingDestination
    ? pendingDestination
    : destination;
  const resolvedPath = resolved.split(/[?#]/, 1)[0];
  return resolvedPath === "/account/security" && passwordEnabled
    ? "/overview"
    : resolved;
}

export function resolveSignUpDestination(): {
  destination: string;
  shouldRemember: boolean;
} {
  return { destination: "/overview", shouldRemember: true };
}

export function clearReturnTo(storage: ReturnToStorage): void {
  storage.removeItem(PENDING_RETURN_TO_KEY);
}
