import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { PdfToImageTool } from "@/components/tools/PdfToImageTool";

export const metadata: Metadata = {
  title: "PDF to JPG",
  description: "Turn each page of a PDF into a JPG image.",
};

export default function Page() {
  return (
    <ToolPage title="PDF to JPG" description="Turn each page of a PDF into a JPG image.">
      <PdfToImageTool format="jpg" />
    </ToolPage>
  );
}