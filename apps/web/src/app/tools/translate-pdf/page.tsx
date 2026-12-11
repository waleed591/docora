import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { TranslateTool } from "@/components/tools/TranslateTool";

export const metadata: Metadata = {
  title: "Translate PDF",
  description: "Translate the text of a PDF into another language.",
};

export default function Page() {
  return (
    <ToolPage title="Translate PDF" description="Translate the text of a PDF. You see exactly what is sent before you agree.">
      <TranslateTool />
    </ToolPage>
  );
}