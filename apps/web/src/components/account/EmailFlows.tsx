"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { inputClass } from "@/components/tools/fields";
import { buttonStyles } from "@/components/ui/button-styles";
import { forgotPassword, resetPassword, verifyEmail } from "@/lib/account-api";

function tokenFromUrl(): string {
  return new URLSearchParams(window.location.search).get("token") ?? "";
}

function initialToken(): string {
  return typeof window === "undefined" ? "" : tokenFromUrl();
}

function Problem({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />
      <p>{message}</p>
    </div>
  );
}

const card = "mx-auto max-w-md space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card";

/** The link in the confirmation email lands here. It is confirmed with a POST, so a mail scanner opening the link can't use it up. */
export function VerifyEmailView() {
  const [token] = useState(initialToken);
  const [state, setState] = useState<"working" | "done" | { error: string }>(
    token ? "working" : { error: "This link is incomplete. Open it again from the email." },
  );

  useEffect(() => {
    if (!token) return;
    verifyEmail(token)
      .then(() => setState("done"))
      .catch((caught: unknown) => setState({ error: caught instanceof Error ? caught.message : "The address couldn't be confirmed." }));
  }, [token]);

  return (
    <section className={card} aria-label="Confirm your email">
      {state === "working" && (
        <p className="flex items-center gap-2 text-sm" role="status">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
          Confirming your email address…
        </p>
      )}
      {state === "done" && (
        <>
          <p className="flex items-center gap-2 text-sm font-medium" role="status">
            <Check className="h-4 w-4 text-green-600" aria-hidden />
            Your email address is confirmed.
          </p>
          <Link href="/account" className={buttonStyles({ size: "sm" })}>
            Go to your account
          </Link>
        </>
      )}
      {typeof state === "object" && (
        <>
          <Problem message={state.error} />
          <p className="text-sm text-muted">
            Sign in and use &ldquo;Send the email again&rdquo; on your <Link href="/account" className="font-medium text-accent-text underline-offset-2 hover:underline">account page</Link>.
          </p>
        </>
      )}
    </section>
  );
}

export function ForgotPasswordView() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request couldn't be sent.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <section className={card} aria-label="Check your email">
        <p className="text-sm" role="status">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. It works once and expires in 1 hour. Check your spam folder too.
        </p>
        <Link href="/account" className="text-sm font-medium text-accent-text underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </section>
    );
  }

  return (
    <section className={card} aria-label="Reset your password">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="forgot-email" className="block text-sm font-medium">
            Your email address
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            className={`${inputClass} mt-1.5`}
          />
        </div>
        {error && <Problem message={error} />}
        <button type="submit" disabled={busy || email === ""} className={buttonStyles({ size: "lg", className: "w-full" })}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          Send the reset link
        </button>
      </form>
    </section>
  );
}

export function ResetPasswordView() {
  const [token] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);


  async function submit() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The password couldn't be changed.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section className={card} aria-label="Password changed">
        <p className="flex items-center gap-2 text-sm font-medium" role="status">
          <Check className="h-4 w-4 text-green-600" aria-hidden />
          Your password was changed, and every device was signed out.
        </p>
        <Link href="/account" className={buttonStyles({ size: "sm" })}>
          Sign in
        </Link>
      </section>
    );
  }
  if (token === "") {
    return (
      <section className={card}>
        <Problem message="This link is incomplete. Open it again from the email, or ask for a new one." />
        <Link href="/forgot-password" className="text-sm font-medium text-accent-text underline-offset-2 hover:underline">
          Ask for a new link
        </Link>
      </section>
    );
  }
  return (
    <section className={card} aria-label="Choose a new password">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="reset-password" className="block text-sm font-medium">
            New password
          </label>
          <input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            maxLength={128}
            onChange={(event) => setPassword(event.target.value)}
            className={`${inputClass} mt-1.5`}
          />
          <p className="mt-1.5 text-xs text-muted">At least 8 characters, not a common password.</p>
        </div>
        {error && <Problem message={error} />}
        <button type="submit" disabled={busy || password === ""} className={buttonStyles({ size: "lg", className: "w-full" })}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          Change password
        </button>
      </form>
    </section>
  );
}