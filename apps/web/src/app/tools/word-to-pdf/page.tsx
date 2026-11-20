import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OfficeToPdfTool } from "@/components/tools/OfficeToPdfTool";

export const metadata: Metadata = {
  title: "Word to PDF",
  description: "Convert a Word document (.docx) to PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Word to PDF" description="Convert a Word document (.docx) to PDF.">
      <OfficeToPdfTool source="word" />
    </ToolPage>
  );
}