import type { Metadata } from "next";
import { PdfToExcelTool } from "@/components/tools/PdfToExcelTool";
import { ToolPage } from "@/components/tools/ToolPage";

export const metadata: Metadata = { title: "PDF to Excel", description: "Pull the tables out of a PDF into an Excel file." };

export default function Page() {
  return (
    <ToolPage title="PDF to Excel" description="Pull the tables out of a PDF into an Excel file, one sheet per table.">
      <PdfToExcelTool />
    </ToolPage>
  );
}