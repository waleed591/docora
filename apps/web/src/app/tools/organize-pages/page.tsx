import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OrganizeTool } from "@/components/tools/OrganizeTool";

export const metadata: Metadata = {
  title: "Organize pages",
  description: "Rearrange, rotate, delete, duplicate and insert pages, with a live view of every page.",
};

export default function Page() {
  return (
    <ToolPage
      title="Organize pages"
      description="Rearrange, rotate, delete, duplicate and insert pages. Bring in pages from other PDFs, and undo any step."
    >
      <OrganizeTool />
    </ToolPage>
  );
}