import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OcrPdfTool } from "@/components/tools/OcrPdfTool";

export const metadata: Metadata = {
  title: "Searchable PDF",
  description: "Turn a scanned PDF into one you can search and select text in.",
};

export default function Page() {
  return (
    <ToolPage title="Searchable PDF" description="Turn a scanned PDF into one you can search and select text in.">
      <OcrPdfTool />
    </ToolPage>
  );
}