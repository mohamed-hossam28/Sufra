export type EmailSignInMethod = "password" | "email_link" | "unavailable";

export type SecondFactorStrategy = "email_code" | "phone_code" | "totp" | "backup_code";

export function chooseEmailSignInMethod(strategies: string[]): EmailSignInMethod {
  if (strategies.includes("password")) return "password";
  if (strategies.includes("email_link")) return "email_link";
  return "unavailable";
}

export function needsSecondFactorVerification(status: string | null | undefined): boolean {
  return status === "needs_second_factor" || status === "needs_client_trust";
}

export function pickSecondFactorStrategy(strategies: string[]): SecondFactorStrategy | null {
  const match = strategies.find((strategy) =>
    strategy === "email_code" ||
    strategy === "phone_code" ||
    strategy === "totp" ||
    strategy === "backup_code",
  );
  return (match as SecondFactorStrategy | undefined) ?? null;
}

export function extractClerkErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const candidate = error as {
      longMessage?: unknown;
      message?: unknown;
      errors?: Array<{ longMessage?: unknown; message?: unknown }>;
    };
    if (typeof candidate.longMessage === "string" && candidate.longMessage.trim()) {
      return candidate.longMessage;
    }
    if (typeof candidate.message === "string" && candidate.message.trim()) {
      return candidate.message;
    }
    const first = candidate.errors?.[0];
    if (typeof first?.longMessage === "string" && first.longMessage.trim()) {
      return first.longMessage;
    }
    if (typeof first?.message === "string" && first.message.trim()) {
      return first.message;
    }
  }
  return fallback;
}
