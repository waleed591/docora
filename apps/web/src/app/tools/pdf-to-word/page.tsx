import type { Metadata } from "next";
import { PdfToWordTool } from "@/components/tools/PdfToWordTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "PDF to Word", description: "Turn a PDF into an editable Word document." };

export default function Page() {
  return (
    <ToolPage title="PDF to Word" description="Turn a PDF into an editable Word draft, with headings, paragraphs, tables and pictures.">
      <PdfToWordTool />
    </ToolPage>
  );
}