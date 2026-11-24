"use client";

import { OfficeDetails } from "@/components/tools/OfficeDetails";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startOfficeToPdf, type OfficeSource } from "@/lib/office-api";

const COPY: Record<
  OfficeSource,
  { accept: string; prompt: string; hint: string; note: string; doneMessage: string }
> = {
  word: {
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    prompt: "Drag and drop your Word document here",
    hint: "Add a .docx file to get started.",
    note: "Layout can differ slightly from Microsoft Word, especially when the document uses fonts that aren't installed on the server.",
    doneMessage: "Your Word document has been converted to PDF.",
  },
  excel: {
    accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    prompt: "Drag and drop your Excel workbook here",
    hint: "Add a .xlsx file to get started.",
    note: "Every sheet is printed using its page setup, so wide sheets can be split across several pages. Very large workbooks may be refused because the PDF would be too long.",
    doneMessage: "Your spreadsheet has been converted to PDF.",
  },
  powerpoint: {
    accept: ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    prompt: "Drag and drop your PowerPoint presentation here",
    hint: "Add a .pptx file to get started.",
    note: "Each slide becomes one page. Animations, transitions and embedded video are not included.",
    doneMessage: "Your presentation has been converted to PDF.",
  },
};

export function OfficeToPdfTool({ source }: { source: OfficeSource }) {
  const copy = COPY[source];

  return (
    <SinglePdfTool
      accept={copy.accept}
      uploadPrompt={copy.prompt}
      emptyHint={copy.hint}
      start={(file) => startOfficeToPdf(file.id, source)}
      runLabel="Convert to PDF"
      busyLabel="Converting your document… this can take a minute"
      doneTitle="Your PDF is ready"
      doneMessage={() => copy.doneMessage}
      resetLabel="Convert another file"
      optionsTitle="Your document"
      options={(file) => (
        <>
          <OfficeDetails fileId={file.id} name={file.name} size={file.size} />
          <p className="text-sm text-muted">{copy.note}</p>
          <p className="text-xs text-muted">
            Only modern files are supported (.docx, .xlsx, .pptx) and files with macros are refused. For an older .doc,
            .xls or .ppt file, open it in Office and save it in the newer format first.
          </p>
        </>
      )}
    />
  );
}