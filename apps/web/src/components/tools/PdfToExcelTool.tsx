"use client";

import { useState } from "react";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startPdfToExcel } from "@/lib/convert-api";

export function PdfToExcelTool() {
  const [lookWithoutLines, setLookWithoutLines] = useState(false);
  const [convertNumbers, setConvertNumbers] = useState(true);

  return (
    <SinglePdfTool
      start={(file) => startPdfToExcel(file.id, lookWithoutLines, convertNumbers)}
      runLabel="Convert to Excel"
      busyLabel="Looking for tables… this can take a minute"
      doneTitle="Your Excel file is ready"
      doneMessage={() => "Each table is on its own sheet, named by page and table (P2-T1). Check the cells against your PDF."}
      resetLabel="Convert another PDF"
      previewResult={false}
      options={() => (
        <>
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={convertNumbers}
              onChange={(event) => setConvertNumbers(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              Turn plain numbers into Excel numbers
              <span className="block text-xs text-muted">1,250.50 becomes a number. Codes like 007, long ids and anything with a symbol stay text.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={lookWithoutLines}
              onChange={(event) => setLookWithoutLines(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              Also look for tables without lines
              <span className="block text-xs text-muted">Uses the alignment of the text. It can mistake ordinary text for a table, so check the result.</span>
            </span>
          </label>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            <li>Tables with ruled lines work best. A table drawn as a picture can&apos;t be read. Run OCR PDF first, then try again.</li>
            <li>Up to 100 pages at a time. If no tables are found, PDF to Word keeps the text instead.</li>
          </ul>
        </>
      )}
    />
  );
}