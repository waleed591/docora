import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { MetadataTool } from "@/components/tools/MetadataTool";

export const metadata: Metadata = {
  title: "Edit metadata",
  description: "Edit the title, author, subject and keywords of a PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Edit metadata" description="Edit the title, author, subject and keywords of a PDF.">
      <MetadataTool />
    </ToolPage>
  );
}