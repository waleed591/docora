"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { AuthPanel } from "@/components/account/AuthPanel";
import { inputClass } from "@/components/tools/fields";
import { buttonStyles } from "@/components/ui/button-styles";
import { useAccount } from "@/hooks/useAccount";
import { changePassword, deleteAccount, signOut } from "@/lib/account-api";
import { VerifyBanner } from "@/components/account/VerifyBanner";

function Problem({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-sm">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />
      <p>{message}</p>
    </div>
  );
}

export function AccountView() {
  const account = useAccount();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [passwordMessage, setPasswordMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [sure, setSure] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"password" | "delete" | "signout" | null>(null);

  if (account.status === "loading") return <p className="text-center text-sm text-muted">Loading…</p>;
  if (account.status === "anonymous") return <AuthPanel intro="Sign in to see your AI usage and manage your account." />;
  const { email, usage } = account.user;

  async function submitPassword() {
    setBusy("password");
    setPasswordMessage(null);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setPasswordMessage({ ok: true, text: "Your password was changed, and your other devices were signed out." });
    } catch (caught) {
      setPasswordMessage({ ok: false, text: caught instanceof Error ? caught.message : "The password couldn't be changed." });
    } finally {
      setBusy(null);
    }
  }

  async function submitDelete() {
    setBusy("delete");
    setDeleteError(null);
    try {
      await deleteAccount(deletePassword);
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : "The account couldn't be deleted.");
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <VerifyBanner />
      <section className="space-y-2 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Your account">
        <h2 className="text-lg font-semibold tracking-tight">{email}</h2>
        <p className="text-sm text-muted">
          AI requests in the last 24 hours: {usage.ai_used} of {usage.ai_limit} (and no more than {usage.ai_minute_limit} a minute). Only tools that send text to an
          outside AI service use your allowance.
        </p>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => {
            setBusy("signout");
            void signOut().finally(() => setBusy(null));
          }}
          className={buttonStyles({ variant: "secondary", size: "sm" })}
        >
          Sign out
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Change password">
        <h2 className="text-base font-semibold">Change password</h2>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submitPassword();
          }}
        >
          <div>
            <label htmlFor="pw-current" className="block text-sm font-medium">
              Current password
            </label>
            <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`${inputClass} mt-1.5`} />
          </div>
          <div>
            <label htmlFor="pw-new" className="block text-sm font-medium">
              New password
            </label>
            <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={`${inputClass} mt-1.5`} />
          </div>
          {passwordMessage &&
            (passwordMessage.ok ? <p className="text-sm text-green-700 dark:text-green-400">{passwordMessage.text}</p> : <Problem message={passwordMessage.text} />)}
          <button type="submit" disabled={busy !== null || current === "" || next === ""} className={buttonStyles({ size: "sm" })}>
            {busy === "password" ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            Change password
          </button>
        </form>
      </section>

      <section className="space-y-3 rounded-2xl border border-red-500/30 bg-surface p-5 shadow-card" aria-label="Delete account">
        <h2 className="text-base font-semibold">Delete account</h2>
        <p className="text-sm text-muted">
          This removes your email, password hash, sign-ins and usage record from the server. It can&apos;t be undone. We don&apos;t keep your documents, so there is nothing
          else to remove.
        </p>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submitDelete();
          }}
        >
          <div>
            <label htmlFor="delete-password" className="block text-sm font-medium">
              Your password
            </label>
            <input id="delete-password" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} className={`${inputClass} mt-1.5`} />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            I understand this can&apos;t be undone
          </label>
          {deleteError && <Problem message={deleteError} />}
          <button type="submit" disabled={busy !== null || !sure || deletePassword === ""} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            Delete my account
          </button>
        </form>
      </section>
    </div>
  );
}