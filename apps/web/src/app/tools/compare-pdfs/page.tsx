import type { Metadata } from "next";
import { CompareTool } from "@/components/tools/CompareTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = {
  title: "Compare PDFs",
  description: "See what changed between two versions of a document, sentence by sentence.",
};

export default function Page() {
  return (
    <ToolPage title="Compare PDFs" description="See what changed between two versions of a document, with pages. Nothing leaves this server.">
      <CompareTool />
    </ToolPage>
  );
}