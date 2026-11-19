import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { PdfToImageTool } from "@/components/tools/PdfToImageTool";

export const metadata: Metadata = {
  title: "PDF to PNG",
  description: "Turn each page of a PDF into a lossless PNG image.",
};

export default function Page() {
  return (
    <ToolPage title="PDF to PNG" description="Turn each page of a PDF into a lossless PNG image.">
      <PdfToImageTool format="png" />
    </ToolPage>
  );
}