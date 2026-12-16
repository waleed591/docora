"use client";

import { useState } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { useAccount } from "@/hooks/useAccount";
import { resendVerification } from "@/lib/account-api";

/** Shown to a signed-in person whose email address isn't confirmed yet, when the server can send email. */
export function VerifyBanner() {
  const account = useAccount();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (account.status !== "signed-in" || !account.user.email_required || account.user.verified) return null;

  async function resend() {
    setBusy(true);
    setMessage(null);
    try {
      const already = await resendVerification();
      setMessage(already ? "Your address is already confirmed." : "Email sent. Check your inbox and spam folder.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "The email couldn't be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="status" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
      <p>
        <strong>Confirm your email address.</strong> We sent a link to {account.user.email}. Tools that send text to an outside AI service need a confirmed
        address.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void resend()} disabled={busy} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          Send the email again
        </button>
        {message && <span className="text-muted">{message}</span>}
      </div>
    </div>
  );
}