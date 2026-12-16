import type { Metadata } from "next";
import { ChatPdfTool } from "@/components/tools/ChatPdfTool";
import { ToolPage } from "@/components/tools/ToolPage";
import { AiGate } from "@/components/account/AiGate";

export const metadata: Metadata = {
  title: "Chat with PDF",
  description: "Ask questions about a PDF and get answers that cite their pages.",
};

export default function Page() {
  return (
    <ToolPage title="Chat with PDF" description="Ask questions about a document. Answers cite the pages they came from, and you see what is sent before you agree.">
      <AiGate><ChatPdfTool /></AiGate>
    </ToolPage>
  );
}