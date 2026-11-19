import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ProtectTool } from "@/components/tools/ProtectTool";

export const metadata: Metadata = {
  title: "Protect PDF",
  description: "Lock a PDF so it needs a password to open.",
};

export default function Page() {
  return (
    <ToolPage title="Protect PDF" description="Lock a PDF so it needs a password to open.">
      <ProtectTool />
    </ToolPage>
  );
}