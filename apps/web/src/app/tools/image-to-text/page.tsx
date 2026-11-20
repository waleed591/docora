import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ImageToTextTool } from "@/components/tools/ImageToTextTool";

export const metadata: Metadata = {
  title: "Image to text",
  description: "Extract the text from a photo or screenshot.",
};

export default function Page() {
  return (
    <ToolPage title="Image to text" description="Extract the text from a photo or screenshot.">
      <ImageToTextTool />
    </ToolPage>
  );
}