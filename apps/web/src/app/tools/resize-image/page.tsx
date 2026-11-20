import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ResizeImageTool } from "@/components/tools/ResizeImageTool";

export const metadata: Metadata = {
  title: "Resize image",
  description: "Change the size of JPG, PNG and WebP images.",
};

export default function Page() {
  return (
    <ToolPage title="Resize image" description="Change the size of JPG, PNG and WebP images.">
      <ResizeImageTool />
    </ToolPage>
  );
}