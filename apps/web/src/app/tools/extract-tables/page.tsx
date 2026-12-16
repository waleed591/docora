import type { Metadata } from "next";
import { TableExtractTool } from "@/components/tools/TableExtractTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "Extract tables", description: "Pull the tables out of a PDF and copy or download them." };

export default function Page() {
  return (
    <ToolPage title="Extract tables" description="Pull the tables out of a PDF, see them on screen, and copy or download each one. Nothing leaves this server.">
      <TableExtractTool />
    </ToolPage>
  );
}