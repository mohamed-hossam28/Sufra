export type EmailSignInMethod = "password" | "email_link" | "unavailable";

export function chooseEmailSignInMethod(strategies: string[]): EmailSignInMethod {
  if (strategies.includes("password")) return "password";
  if (strategies.includes("email_link")) return "email_link";
  return "unavailable";
}
