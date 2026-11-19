import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { WatermarkTool } from "@/components/tools/WatermarkTool";

export const metadata: Metadata = {
  title: "Add watermark",
  description: "Stamp text across every page of a PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Add watermark" description="Stamp text across every page of a PDF.">
      <WatermarkTool />
    </ToolPage>
  );
}