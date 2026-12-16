import type { Metadata } from "next";
import { AiSummaryTool } from "@/components/tools/AiSummaryTool";
import { ToolPage } from "@/components/tools/ToolPage";
import { AiGate } from "@/components/account/AiGate";

export const metadata: Metadata = {
  title: "Summarise PDF",
  description: "A short summary of a PDF, with a clear notice of what is sent.",
};

export default function Page() {
  return (
    <ToolPage title="Summarise PDF" description="Get the main points of a PDF. You see exactly what is sent before you agree.">
      <AiGate><AiSummaryTool /></AiGate>
    </ToolPage>
  );
}