import type { Metadata } from "next";
import { ExtractTool } from "@/components/tools/ExtractTool";
import { ToolPage } from "@/components/tools/ToolPage";
import { AiGate } from "@/components/account/AiGate";

export const metadata: Metadata = {
  title: "Contract analysis",
  description: "Pull the parties, dates, term, termination and other key clauses out of a contract, with their pages.",
};

export default function Page() {
  return (
    <ToolPage title="Contract analysis" description="Pull out the key clauses of a contract, each with its page. This is a reading aid, not legal advice.">
      <AiGate><ExtractTool kind="contract" /></AiGate>
    </ToolPage>
  );
}