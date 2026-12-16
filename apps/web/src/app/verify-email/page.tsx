import type { Metadata } from "next";
import { VerifyEmailView } from "@/components/account/EmailFlows";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

export default function Page() {
  return (
    <ToolPage title="Confirm your email" description="One moment while we confirm your address.">
      <VerifyEmailView />
    </ToolPage>
  );
}