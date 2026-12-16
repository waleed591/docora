import type { Metadata } from "next";
import { RepairPdfTool } from "@/components/tools/RepairPdfTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Repair PDF", description: "Rebuild a damaged PDF that won't open." };

export default function Page() {
  return (
    <ToolPage title="Repair PDF" description="Rebuild a damaged PDF that won't open, keeping every page that can still be read.">
      <RepairPdfTool />
    </ToolPage>
  );
}