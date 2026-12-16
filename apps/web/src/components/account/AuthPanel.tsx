"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { inputClass } from "@/components/tools/fields";
import { buttonStyles } from "@/components/ui/button-styles";
import { register, signIn } from "@/lib/account-api";
import Link from "next/link";

export function AuthPanel({ intro }: { intro?: string }) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "signin") await signIn(email, password);
      else await register(email, password);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const registering = mode === "register";
  return (
    <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label={registering ? "Create an account" : "Sign in"}>
      <h2 className="text-lg font-semibold tracking-tight">{registering ? "Create an account" : "Sign in"}</h2>
      {intro && <p className="text-sm text-muted">{intro}</p>}
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="auth-email" className="block text-sm font-medium">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            className={`${inputClass} mt-1.5`}
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="block text-sm font-medium">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            autoComplete={registering ? "new-password" : "current-password"}
            required
            value={password}
            maxLength={128}
            onChange={(event) => setPassword(event.target.value)}
            className={`${inputClass} mt-1.5`}
          />
          {registering && <p className="mt-1.5 text-xs text-muted">At least 8 characters, not a common password.</p>}
          {!registering && (
            <p className="mt-1.5 text-xs">
              <Link href="/forgot-password" className="font-medium text-accent-text underline-offset-2 hover:underline">
                Forgot your password?
              </Link>
            </p>
          )}
        </div>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />
            <p>{error}</p>
          </div>
        )}
        <button type="submit" disabled={busy || email === "" || password === ""} className={buttonStyles({ size: "lg", className: "w-full" })}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {registering ? "Create account" : "Sign in"}
        </button>
      </form>
      {registering && (
        <p className="text-xs text-muted">
          We&apos;ll email you a link to confirm your address, which also lets you reset a forgotten password. We store your email, a hash of your password and
          how many AI requests you make. We don&apos;t store your documents.
        </p>
      )}
      <p className="text-sm text-muted">
        {registering ? "Already have an account? " : "New here? "}
        <button
          type="button"
          onClick={() => {
            setMode(registering ? "signin" : "register");
            setError(null);
          }}
          className="font-medium text-accent-text underline-offset-2 hover:underline"
        >
          {registering ? "Sign in" : "Create an account"}
        </button>
      </p>
    </section>
  );
}