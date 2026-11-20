import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { CompressImageTool } from "@/components/tools/CompressImageTool";

export const metadata: Metadata = {
  title: "Compress image",
  description: "Make JPG, PNG and WebP images smaller.",
};

export default function Page() {
  return (
    <ToolPage title="Compress image" description="Make JPG, PNG and WebP images smaller.">
      <CompressImageTool />
    </ToolPage>
  );
}