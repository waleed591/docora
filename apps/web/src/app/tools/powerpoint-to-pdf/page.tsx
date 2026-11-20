import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OfficeToPdfTool } from "@/components/tools/OfficeToPdfTool";

export const metadata: Metadata = {
  title: "PowerPoint to PDF",
  description: "Convert a PowerPoint presentation (.pptx) to PDF.",
};

export default function Page() {
  return (
    <ToolPage title="PowerPoint to PDF" description="Convert a PowerPoint presentation (.pptx) to PDF.">
      <OfficeToPdfTool source="powerpoint" />
    </ToolPage>
  );
}