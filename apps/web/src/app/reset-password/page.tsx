import type { Metadata } from "next";
import { ResetPasswordView } from "@/components/account/EmailFlows";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function Page() {
  return (
    <ToolPage title="Choose a new password" description="This signs you out of every device.">
      <ResetPasswordView />
    </ToolPage>
  );
}