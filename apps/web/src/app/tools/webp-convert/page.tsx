import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ConvertImageTool } from "@/components/tools/ConvertImageTool";

export const metadata: Metadata = {
  title: "WebP converter",
  description: "Convert images to or from WebP.",
};

export default function Page() {
  return (
    <ToolPage title="WebP converter" description="Convert images to or from WebP.">
      <ConvertImageTool targets={["webp", "jpeg", "png"]} accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" prompt="Drag and drop your images here" />
    </ToolPage>
  );
}