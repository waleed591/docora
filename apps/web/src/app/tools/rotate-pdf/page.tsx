import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { RotateTool } from "@/components/tools/RotateTool";

export const metadata: Metadata = {
  title: "Rotate PDF",
  description: "Rotate all pages or just the ones you choose.",
};

export default function Page() {
  return (
    <ToolPage title="Rotate PDF" description="Rotate all pages or just the ones you choose.">
      <RotateTool />
    </ToolPage>
  );
}