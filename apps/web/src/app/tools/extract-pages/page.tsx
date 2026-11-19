import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { PageSelectTool } from "@/components/tools/PageSelectTool";

export const metadata: Metadata = {
  title: "Extract pages",
  description: "Pull selected pages out into a new PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Extract pages" description="Pull selected pages out into a new PDF.">
      <PageSelectTool mode="extract" />
    </ToolPage>
  );
}