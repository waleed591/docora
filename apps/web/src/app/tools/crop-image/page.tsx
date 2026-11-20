import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { CropImageTool } from "@/components/tools/CropImageTool";

export const metadata: Metadata = {
  title: "Crop image",
  description: "Cut an image down to the area you need.",
};

export default function Page() {
  return (
    <ToolPage title="Crop image" description="Cut an image down to the area you need.">
      <CropImageTool />
    </ToolPage>
  );
}