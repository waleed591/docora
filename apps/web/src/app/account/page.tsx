import type { Metadata } from "next";
import { AccountView } from "@/components/account/AccountView";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default function Page() {
  return (
    <ToolPage title="Your account" description="Sign in, see your AI usage, change your password or delete your account.">
      <AccountView />
    </ToolPage>
  );
}