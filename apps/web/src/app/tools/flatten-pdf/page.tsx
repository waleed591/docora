import type { Metadata } from "next";
import { FlattenPdfTool } from "@/components/tools/FlattenPdfTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = {
  title: "Flatten PDF",
  description: "Turn every page into a picture, with comments and form fields built in.",
};

export default function Page() {
  return (
    <ToolPage
      title="Flatten PDF"
      description="Turn every page into a picture, so comments, highlights and form fields can't be changed or removed."
    >
      <FlattenPdfTool />
    </ToolPage>
  );
}