"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { AuthPanel } from "@/components/account/AuthPanel";
import { useAccount } from "@/hooks/useAccount";
import { getAiInfo } from "@/lib/ai-api";
import { VerifyBanner } from "@/components/account/VerifyBanner";

/** Wraps an AI tool. Tools that keep text on this server stay open, and tools that send it to an outside service need an account. */
export function AiGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [external, setExternal] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAiInfo()
      .then((info) => {
        if (!cancelled) setExternal(info.external);
      })
      .catch(() => {
        if (!cancelled) setExternal(false); // the tool itself shows the problem
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (external === null || (external && account.status === "loading")) {
    return <p className="text-center text-sm text-muted">Loading…</p>;
  }
  if (!external) return <>{children}</>;
  if (account.status === "anonymous") {
    return <AuthPanel intro="This tool sends your document's text to an outside AI service, so you need an account. Each account has a daily allowance, which keeps the service free of abuse." />;
  }
  if (account.status !== "signed-in") return null;
  const { email, usage } = account.user;
  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-border bg-surface-2 px-4 py-2 text-sm text-muted">
        Signed in as <strong className="text-foreground">{email}</strong>. AI requests in the last 24 hours: {usage.ai_used} of {usage.ai_limit}.{" "}
        <Link href="/account" className="font-medium text-accent-text underline-offset-2 hover:underline">
          Account
        </Link>
      </p>
      <VerifyBanner />
      {children}
    </div>
  );
}