import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ImagesToPdfTool } from "@/components/tools/ImagesToPdfTool";

export const metadata: Metadata = {
  title: "JPG to PDF",
  description: "Combine JPG images into one PDF, in the order you choose.",
};

export default function Page() {
  return (
    <ToolPage title="JPG to PDF" description="Combine JPG images into one PDF, in the order you choose.">
      <ImagesToPdfTool accept=".jpg,.jpeg,image/jpeg" prompt="Drag and drop your JPG images here" />
    </ToolPage>
  );
}