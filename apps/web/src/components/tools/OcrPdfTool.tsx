"use client";

import { useState } from "react";
import { OcrResultView } from "@/components/pdf/OcrResultView";
import { LanguageSelect } from "@/components/tools/LanguageSelect";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { API_URL } from "@/lib/api";
import { startOcrPdf } from "@/lib/ocr-api";

export function OcrPdfTool() {
  const [language, setLanguage] = useState("eng");
  const [skipText, setSkipText] = useState(true);

  return (
    <SinglePdfTool
      start={(file) => startOcrPdf(file.id, language, skipText)}
      runLabel="Make searchable"
      busyLabel="Recognising text… this can take a minute"
      doneTitle="Your PDF is searchable"
      doneMessage={() => "Text recognition is complete. You can now search and copy text in the PDF."}
      resetLabel="Recognise another PDF"
      previewResult={false}
      resultExtra={(_file, job) => (job.download_url ? <OcrResultView url={`${API_URL}${job.download_url}`} /> : null)}
      options={() => (
        <>
          <LanguageSelect id="ocr-language" value={language} onChange={setLanguage} />
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={skipText}
              onChange={(e) => setSkipText(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>Leave pages that already contain text exactly as they are</span>
          </label>
          <p className="text-xs text-muted">
            Up to 20 pages at a time. Scanned pages are kept as images with an invisible text layer added, so the result
            can be larger than the original. Use Split PDF first for longer documents.
          </p>
        </>
      )}
    />
  );
}