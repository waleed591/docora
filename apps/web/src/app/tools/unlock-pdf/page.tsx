import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { UnlockTool } from "@/components/tools/UnlockTool";

export const metadata: Metadata = {
  title: "Unlock PDF",
  description: "Remove the password from a PDF you have access to.",
};

export default function Page() {
  return (
    <ToolPage title="Unlock PDF" description="Remove the password from a PDF you have access to.">
      <UnlockTool />
    </ToolPage>
  );
}