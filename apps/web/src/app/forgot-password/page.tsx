// src/app/forgot-password/page.tsx
import type { Metadata } from "next";
import { ForgotPasswordView } from "@/components/account/EmailFlows";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Forgot your password", robots: { index: false } };

export default function Page() {
  return (
    <ToolPage title="Forgot your password?" description="Enter your email address and we'll send you a link to choose a new one.">
      <ForgotPasswordView />
    </ToolPage>
  );
}