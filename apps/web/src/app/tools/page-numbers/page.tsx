import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { PageNumbersTool } from "@/components/tools/PageNumbersTool";

export const metadata: Metadata = {
  title: "Add page numbers",
  description: "Add page numbers to every page of a PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Add page numbers" description="Add page numbers to every page of a PDF.">
      <PageNumbersTool />
    </ToolPage>
  );
}