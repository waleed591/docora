import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ConvertImageTool } from "@/components/tools/ConvertImageTool";

export const metadata: Metadata = {
  title: "JPG to PNG",
  description: "Convert JPG images to lossless PNG.",
};

export default function Page() {
  return (
    <ToolPage title="JPG to PNG" description="Convert JPG images to lossless PNG.">
      <ConvertImageTool targets={["png"]} accept=".jpg,.jpeg,image/jpeg" prompt="Drag and drop your JPG images here" />
    </ToolPage>
  );
}