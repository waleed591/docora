import type { Metadata } from "next";
import { PdfToPowerPointTool } from "@/components/tools/PdfToPowerPointTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "PDF to PowerPoint", description: "Turn each page of a PDF into a slide." };

export default function Page() {
  return (
    <ToolPage title="PDF to PowerPoint" description="Turn each page of a PDF into a slide, as an exact picture or as editable text.">
      <PdfToPowerPointTool />
    </ToolPage>
  );
}