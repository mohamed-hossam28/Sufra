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
  forgotPassword: string;
  sendResetCode: string;
  resetCodeSent: string;
  verificationCodeLabel: string;
  verifyCode: string;
  newPasswordLabel: string;
  newPasswordHelp: string;
  saveNewPassword: string;
  backToSignIn: string;
  additionalVerification: string;
  popupBlocked: string;
}

interface SignInFlowProps {
  copy: SignInFlowCopy;
  completionUrl: string;
  securityUrl: string;
  googleCallbackUrl: string;
  onPasswordSetupRequired: (required: boolean) => void;
}

type Step =
  | "email"
  | "password"
  | "link-sent"
  | "verifying"
  | "reset-email"
  | "reset-code"
  | "new-password"
  | "second-factor";

type SecondFactorStrategy = "email_code" | "phone_code" | "totp" | "backup_code";

function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
}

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
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [secondFactorCode, setSecondFactorCode] = useState("");
  const [secondFactorStrategy, setSecondFactorStrategy] = useState<SecondFactorStrategy | null>(null);
  const [step, setStep] = useState<Step>(() =>
    window.location.pathname.endsWith("/forgot-password") ? "reset-email" : "email",
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const finalizing = useRef(false);
  const googlePopup = useRef<Window | null>(null);
  const isBusy = fetchStatus === "fetching";
  const isEmailLinkCallback = window.location.pathname.endsWith("/sign-in/email-link");
  const setupPasswordRequested =
    new URLSearchParams(window.location.search).get("passwordSetup") === "1";

  useEffect(() => {
    function completeInOpener(redirectUrl: unknown) {
      if (!googlePopup.current || typeof redirectUrl !== "string") return;
      try {
        const target = new URL(redirectUrl, window.location.origin);
        if (target.origin !== window.location.origin) return;
        googlePopup.current.close();
        googlePopup.current = null;
        window.location.assign(target.toString());
      } catch {
        setError(copy.genericError);
      }
    }

    function handleWindowMessage(event: MessageEvent) {
      if (
        event.origin !== window.location.origin ||
        event.source !== googlePopup.current ||
        event.data?.type !== "sufra-google-sign-in-complete"
      ) return;
      completeInOpener(event.data.redirectUrl);
    }

    const channel = typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel("sufra-google-sign-in");
    function handleChannelMessage(event: MessageEvent) {
      if (event.data?.type === "sufra-google-sign-in-complete") {
        completeInOpener(event.data.redirectUrl);
      }
    }

    window.addEventListener("message", handleWindowMessage);
    channel?.addEventListener("message", handleChannelMessage);
    return () => {
      window.removeEventListener("message", handleWindowMessage);
      channel?.removeEventListener("message", handleChannelMessage);
      channel?.close();
    };
  }, [copy.genericError]);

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

    try {
      const { error: createError } = await signIn.create({ identifier: normalizedEmail });
      if (createError) {
        setError(getErrorMessage(createError, copy.genericError));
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
        setError(getErrorMessage(sendError, copy.genericError));
        return;
      }
      setStep("link-sent");
      setMessage(copy.linkSent);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const { error: passwordError } = await signIn.password({ password });
      if (passwordError) {
        setError(getErrorMessage(passwordError, copy.genericError));
        return;
      }
      if (signIn.status === "complete") {
        onPasswordSetupRequired(false);
        clearReturnTo(window.localStorage);
        await finalize(completionUrl);
        return;
      }
      if (signIn.status === "needs_new_password") {
        setStep("new-password");
        return;
      }
      if (signIn.status === "needs_second_factor") {
        const strategy = signIn.supportedSecondFactors.find((factor) =>
          factor.strategy === "email_code" ||
          factor.strategy === "phone_code" ||
          factor.strategy === "totp" ||
          factor.strategy === "backup_code",
        )?.strategy as SecondFactorStrategy | undefined;
        if (!strategy) {
          setError(copy.additionalVerification);
          return;
        }
        if (strategy === "email_code") {
          const { error: codeError } = await signIn.mfa.sendEmailCode();
          if (codeError) {
            setError(getErrorMessage(codeError, copy.genericError));
            return;
          }
        } else if (strategy === "phone_code") {
          const { error: codeError } = await signIn.mfa.sendPhoneCode();
          if (codeError) {
            setError(getErrorMessage(codeError, copy.genericError));
            return;
          }
        }
        setSecondFactorStrategy(strategy);
        setSecondFactorCode("");
        setStep("second-factor");
        return;
      }
      setError(copy.genericError);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function signInWithGoogle() {
    setError("");
    const popup = window.open("about:blank", "", "popup,width=600,height=800");
    if (!popup) {
      setError(copy.popupBlocked);
      return;
    }
    googlePopup.current = popup;

    try {
      const { error: ssoError } = await signIn.sso({
        strategy: "oauth_google",
        redirectUrl: googleCallbackUrl,
        redirectCallbackUrl: googleCallbackUrl,
        popup,
      });
      if (ssoError) {
        popup.close();
        googlePopup.current = null;
        setError(getErrorMessage(ssoError, copy.genericError));
      }
    } catch (caught) {
      popup.close();
      googlePopup.current = null;
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function sendPasswordReset() {
    setError("");
    setMessage("");
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setStep("reset-email");
      return;
    }

    try {
      if (signIn.status === "needs_identifier") {
        const { error: createError } = await signIn.create({ identifier: normalizedEmail });
        if (createError) {
          setError(getErrorMessage(createError, copy.genericError));
          return;
        }
      }
      const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
      if (sendError) {
        setError(getErrorMessage(sendError, copy.genericError));
        return;
      }
      setStep("reset-code");
      setMessage(copy.resetCodeSent);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function submitResetEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendPasswordReset();
  }

  async function submitResetCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const { error: verifyError } = await signIn.resetPasswordEmailCode.verifyCode({
        code: resetCode.trim(),
      });
      if (verifyError) {
        setError(getErrorMessage(verifyError, copy.genericError));
        return;
      }
      if (signIn.status === "needs_new_password") {
        setStep("new-password");
        return;
      }
      setError(copy.genericError);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function submitNewPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const { error: passwordError } = await signIn.resetPasswordEmailCode.submitPassword({
        password: newPassword,
      });
      if (passwordError) {
        setError(getErrorMessage(passwordError, copy.genericError));
        return;
      }
      if (signIn.status === "complete") {
        onPasswordSetupRequired(false);
        clearReturnTo(window.localStorage);
        await finalize(completionUrl);
        return;
      }
      setError(copy.genericError);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function submitSecondFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!secondFactorStrategy) {
      setError(copy.additionalVerification);
      return;
    }
    try {
      const code = secondFactorCode.trim();
      const response = secondFactorStrategy === "email_code"
        ? await signIn.mfa.verifyEmailCode({ code })
        : secondFactorStrategy === "phone_code"
          ? await signIn.mfa.verifyPhoneCode({ code })
          : secondFactorStrategy === "totp"
            ? await signIn.mfa.verifyTOTP({ code })
            : await signIn.mfa.verifyBackupCode({ code });
      if (response.error) {
        setError(getErrorMessage(response.error, copy.genericError));
        return;
      }
      if (signIn.status === "complete") {
        onPasswordSetupRequired(false);
        clearReturnTo(window.localStorage);
        await finalize(completionUrl);
        return;
      }
      setError(copy.genericError);
    } catch (caught) {
      setError(getErrorMessage(caught, copy.genericError));
    }
  }

  async function resetEmail() {
    await signIn.reset();
    onPasswordSetupRequired(false);
    clearReturnTo(window.localStorage);
    setPassword("");
    setError("");
    setMessage("");
    setStep("email");
    setResetCode("");
    setNewPassword("");
    setSecondFactorCode("");
    setSecondFactorStrategy(null);
    navigate("/sign-in");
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
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={() => setStep("reset-email")}>{copy.forgotPassword}</button>
    </form>}

    {step === "password" && <form onSubmit={submitPassword}>
      <div className="field-stack">
        <label htmlFor="sign-in-password">{copy.passwordLabel}</label>
        <input id="sign-in-password" className="text-input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || !password}>{copy.signIn}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={() => { void sendPasswordReset(); }}>{copy.forgotPassword}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.useAnotherEmail}</button>
    </form>}

    {step === "link-sent" && <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.useAnotherEmail}</button>}
    {step === "verifying" && <div className="notice-recovery" role="status">{copy.checkingLink}</div>}
    {step === "reset-email" && <form onSubmit={submitResetEmail}>
      <div className="field-stack">
        <label htmlFor="reset-email">{copy.emailLabel}</label>
        <input id="reset-email" className="text-input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || !email.trim()}>{copy.sendResetCode}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.backToSignIn}</button>
    </form>}
    {step === "reset-code" && <form onSubmit={submitResetCode}>
      <div className="field-stack">
        <label htmlFor="reset-code">{copy.verificationCodeLabel}</label>
        <input id="reset-code" className="text-input" type="text" autoComplete="one-time-code" required value={resetCode} onChange={(event) => setResetCode(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || !resetCode.trim()}>{copy.verifyCode}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.backToSignIn}</button>
    </form>}
    {step === "new-password" && <form onSubmit={submitNewPassword}>
      <div className="field-stack">
        <label htmlFor="new-reset-password">{copy.newPasswordLabel}</label>
        <input id="new-reset-password" className="text-input" type="password" autoComplete="new-password" minLength={15} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        <span className="field-help">{copy.newPasswordHelp}</span>
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || newPassword.length < 15}>{copy.saveNewPassword}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.backToSignIn}</button>
    </form>}
    {step === "second-factor" && <form onSubmit={submitSecondFactor}>
      <div className="field-stack">
        <label htmlFor="second-factor-code">{copy.verificationCodeLabel}</label>
        <input id="second-factor-code" className="text-input" type="text" autoComplete="one-time-code" required value={secondFactorCode} onChange={(event) => setSecondFactorCode(event.target.value)} />
      </div>
      <button className="form-submit" type="submit" disabled={isBusy || !secondFactorCode.trim()}>{copy.verifyCode}</button>
      <button className="auth-text-button" type="button" disabled={isBusy} onClick={resetEmail}>{copy.backToSignIn}</button>
    </form>}
    <p className="auth-signup-link">{copy.noAccount} <Link href="/sign-up">{copy.signUp}</Link></p>
  </div>;
}
