import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ConvertImageTool } from "@/components/tools/ConvertImageTool";

export const metadata: Metadata = {
  title: "PNG to JPG",
  description: "Convert PNG images to JPG. Transparent areas become white.",
};

export default function Page() {
  return (
    <ToolPage title="PNG to JPG" description="Convert PNG images to JPG. Transparent areas become white.">
      <ConvertImageTool targets={["jpeg"]} accept=".png,image/png" prompt="Drag and drop your PNG images here" />
    </ToolPage>
  );
}