import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { ReorderTool } from "@/components/tools/ReorderTool";

export const metadata: Metadata = {
  title: "Reorder pages",
  description: "Put the pages of a PDF in a new order.",
};

export default function Page() {
  return (
    <ToolPage title="Reorder pages" description="Put the pages of a PDF in a new order.">
      <ReorderTool />
    </ToolPage>
  );
}