import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { PageSelectTool } from "@/components/tools/PageSelectTool";

export const metadata: Metadata = {
  title: "Delete pages",
  description: "Remove the pages you do not need from a PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Delete pages" description="Remove the pages you do not need from a PDF.">
      <PageSelectTool mode="delete" />
    </ToolPage>
  );
}