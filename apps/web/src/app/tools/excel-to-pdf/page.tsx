import type { Metadata } from "next";
import { ToolPage } from "@/components/tools/ToolPage";
import { OfficeToPdfTool } from "@/components/tools/OfficeToPdfTool";

export const metadata: Metadata = {
  title: "Excel to PDF",
  description: "Convert an Excel workbook (.xlsx) to PDF.",
};

export default function Page() {
  return (
    <ToolPage title="Excel to PDF" description="Convert an Excel workbook (.xlsx) to PDF.">
      <OfficeToPdfTool source="excel" />
    </ToolPage>
  );
}