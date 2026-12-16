"use client";

import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startPdfToWord } from "@/lib/convert-api";

export function PdfToWordTool() {
  return (
    <SinglePdfTool
      start={(file) => startPdfToWord(file.id)}
      runLabel="Convert to Word"
      busyLabel="Converting your PDF… this can take a minute"
      doneTitle="Your Word document is ready"
      doneMessage={() => "Check it against your PDF. The text, headings and tables are editable."}
      resetLabel="Convert another PDF"
      previewResult={false}
      options={() => (
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>
            You get an editable <strong className="text-foreground">draft</strong>, not an exact copy. Headings are found by their size, paragraphs by their
            spacing, and ruled tables become Word tables. Pictures are included.
          </li>
          <li>Fonts, colours and exact positions aren&apos;t kept. Pages with several columns are read straight across the columns.</li>
          <li>Scanned pages have no text. Run OCR PDF first. Pages with no text are marked in the document.</li>
          <li>Up to 100 pages at a time. Use Split PDF first for longer documents.</li>
        </ul>
      )}
    />
  );
}