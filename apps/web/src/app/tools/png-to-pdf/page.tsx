import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ImagesToPdfTool } from "@/components/tools/ImagesToPdfTool";

export const metadata: Metadata = {
  title: "PNG to PDF",
  description: "Combine PNG images into one PDF, in the order you choose.",
};

export default function Page() {
  return (
    <ToolPage title="PNG to PDF" description="Combine PNG images into one PDF, in the order you choose.">
      <ImagesToPdfTool accept=".png,image/png" prompt="Drag and drop your PNG images here" />
    </ToolPage>
  );
}