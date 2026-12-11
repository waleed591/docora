import type { Metadata } from "next";
import { KeyInfoTool } from "@/components/tools/KeyInfoTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = {
  title: "Key dates and amounts",
  description: "List the dates and currency amounts in a PDF, with their pages.",
};

export default function Page() {
  return (
    <ToolPage title="Key dates and amounts" description="List the dates and currency amounts in a PDF with the page and line they came from. Nothing leaves this server.">
      <KeyInfoTool />
    </ToolPage>
  );
}