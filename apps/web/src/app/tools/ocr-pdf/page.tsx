import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OcrPdfTool } from "@/components/tools/OcrPdfTool";

export const metadata: Metadata = {
  title: "OCR PDF",
  description: "Recognise the text in a scanned PDF so you can search and copy it.",
};

export default function Page() {
  return (
    <ToolPage title="OCR PDF" description="Recognise the text in a scanned PDF so you can search and copy it.">
      <OcrPdfTool />
    </ToolPage>
  );
}