import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useSignIn } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { chooseEmailSignInMethod } from "../lib/email-sign-in";
import { clearReturnTo, rememberReturnTo } from "../lib/return-to";

export interface SignInFlowCopy {
  google: string;
  or: string;
  emailLabel: string;
  continue: string;
  passwordLabel: string;
  signIn: string;
  useAnotherEmail: string;
  linkSent: string;
  linkInstructions: string;
  unsupportedLink: string;
  genericError: string;
  checkingLink: string;
  expiredLink: string;
  retry: string;
  noAccount: string;
  signUp: string;
}

interface SignInFlowProps {
  copy: SignInFlowCopy;
  completionUrl: string;
  securityUrl: string;
  googleCallbackUrl: string;
  onPasswordSetupRequired: (required: boolean) => void;
}

type Step = "email" | "password" | "link-sent" | "verifying";

export function SignInFlow({
  copy,
  completionUrl,
  securityUrl,
  googleCallbackUrl,
  onPasswordSetupRequired,
}: SignInFlowProps) {
  const { signIn, fetchStatus } = useSignIn();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const finalizing = useRef(false);
  const isBusy = fetchStatus === "fetching";
  const isEmailLinkCallback = window.location.pathname.endsWith("/sign-in/email-link");
  const setupPasswordRequested =
    new URLSearchParams(window.location.search).get("passwordSetup") === "1";

  const finalize = useCallback(async (destination: string) => {
    if (finalizing.current || signIn.status !== "complete") return;
    finalizing.current = true;
    const { error: finalizeError } = await signIn.finalize({
      navigate: ({ decorateUrl }) => {
        const url = decorateUrl(destination);
        if (/^https?:\/\//.test(url)) {
          window.location.href = url;
        } else {
          const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
          const relativePath = basePath && url.startsWith(basePath)
            ? url.slice(basePath.length) || "/"
            : url;
          navigate(relativePath);
        }
      },
    });
    if (finalizeError) {
      finalizing.current = false;
      setError(finalizeError.message || copy.genericError);
    }
  }, [copy.genericError, navigate, signIn]);

  useEffect(() => {
    if (!isEmailLinkCallback) return;
    setStep("verifying");
    if (setupPasswordRequested) {
      onPasswordSetupRequired(true);
      rememberReturnTo(window.localStorage, "/account/security", window.location.origin);
    }

    const status = signIn.emailLink.verification?.status;
    if (status === "verified" && signIn.status === "complete") {
      void finalize(securityUrl);
    } else if (status && status !== "verified") {
      setError(copy.expiredLink);
      setStep("email");
    }
  }, [
    copy.expiredLink,
    finalize,
    isEmailLinkCallback,
    onPasswordSetupRequired,
    securityUrl,
    setupPasswordRequested,
    signIn.emailLink.verification?.status,
    signIn.status,
  ]);

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedEmail = email.trim();
    if (!normalizedEmail) return;

    const { error: createError } = await signIn.create({ identifier: normalizedEmail });
    if (createError) {
      setError(createError.message || copy.genericError);
      return;
    }

    const method = chooseEmailSignInMethod(
      signIn.supportedFirstFactors.map((factor) => factor.strategy),
    );
    if (method === "password") {
      setStep("password");
      return;
    }
    if (method === "unavailable") {
      setError(copy.unsupportedLink);
      return;
    }

    onPasswordSetupRequired(true);
    rememberReturnTo(window.localStorage, "/account/security", window.location.origin);
    const verificationUrl = new URL(
      `${import.meta.env.BASE_URL.replace(/\/$/, "")}/sign-in/email-link`,
      window.location.origin,
    );
    verificationUrl.searchParams.set("passwordSetup", "1");
    verificationUrl.searchParams.set("returnTo", "/account/security");
    const { error: sendError } = await signIn.emailLink.sendLink({
      verificationUrl: verificationUrl.toString(),
    });
    if (sendError) {
      onPasswordSetupRequired(false);
      clearReturnTo(window.localStorage);
      setError(sendError.message || copy.genericError);
      return;
    }
    setStep("link-sent");
    setMessage(copy.linkSent);
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const { error: passwordError } = await signIn.password({ password });
    if (passwordError) {
      setError(passwordError.message || copy.genericError);
      return;
    }
    if (signIn.status === "complete") {
      onPasswordSetupRequired(false);
      clearReturnTo(window.localStorage);
      await finalize(completionUrl);
      return;
    }
    setError(copy.genericError);
  }

  async function signInWithGoogle() {
    setError("");
    const { error: ssoError } = await signIn.sso({
      strategy: "oauth_google",
      redirectUrl: completionUrl,
      redirectCallbackUrl: googleCallbackUrl,
    });
    if (ssoError) setError(ssoError.message || copy.genericError);
  }

  async function resetEmail() {
    await signIn.reset();
    onPasswordSetupRequired(false);
    clearReturnTo(window.localStorage);
    setPassword("");
    setError("");
    setMessage("");
    setStep("email");
  }

  if (isEmailLinkCallback) {
    return <div className="sign-in-flow">
      {error
        ? <div className="form-error" role="alert">{error}</div>
        : <div className="notice-recovery" role="status">{copy.checkingLink}</div>}
      {error && <button className="form-submit" type="button" onClick={() => { window.location.href = "/sign-in"; }}>{copy.retry}</button>}
    </div>;
  }

  return <div className="sign-in-flow">
    <button className="button-secondary auth-google-button" type="button" disabled={isBusy} onClick={signInWithGoogle}>
      <span aria-hidden="true" className="google-mark">G</span>{copy.google}
    </button>
    <div className="auth-divider"><span>{copy.or}</span></div>

    {error && <div className="form-error" role="alert">{error}</div>}
    {message && <div className="notice-recovery" role="status">{message}<br />{copy.linkInstructions}</div>}

    {step === "email" && <form onSubmit={submitEmail}>
      <div className="field-stack">
        <label htmlFor="sign-in-email">{copy.emailLabel}</label>
        <input id="sign-in-email" className="text-input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy}>{copy.continue}</button>
    </form>}

    {step === "password" && <form onSubmit={submitPassword}>
      <div className="field-stack">
        <label htmlFor="sign-in-password">{copy.passwordLabel}</label>
        <input id="sign-in-password" className="text-input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || !password}>{copy.signIn}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.useAnotherEmail}</button>
    </form>}

    {step === "link-sent" && <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.useAnotherEmail}</button>}
    {step === "verifying" && <div className="notice-recovery" role="status">{copy.checkingLink}</div>}
    <p className="auth-signup-link">{copy.noAccount} <Link href="/sign-up">{copy.signUp}</Link></p>
  </div>;
}
