import type { Metadata } from "next";
import { ExtractTool } from "@/components/tools/ExtractTool";
import { ToolPage } from "@/components/tools/ToolPage";
import { AiGate } from "@/components/account/AiGate";

export const metadata: Metadata = {
  title: "Invoice data extraction",
  description: "Pull the number, dates, totals and line items out of an invoice, with their pages.",
};

export default function Page() {
  return (
    <ToolPage title="Invoice data extraction" description="Pull the key details out of an invoice, each with the page it came from. You see what is sent before you agree.">
      <AiGate><ExtractTool kind="invoice" /></AiGate>
    </ToolPage>
  );
}