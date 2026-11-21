"use client";

import { useState } from "react";
import { PagePicker } from "@/components/pdf/PagePicker";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startDeletePages, startExtractPages } from "@/lib/api";
import { pagesToRanges } from "@/lib/pdf/page-ranges";

const COPY = {
  delete: {
    runLabel: "Delete pages",
    busyLabel: "Deleting pages…",
    doneTitle: "The pages are deleted",
    doneMessage: "Your PDF is ready without those pages.",
    resetLabel: "Edit another PDF",
  },
  extract: {
    runLabel: "Extract pages",
    busyLabel: "Extracting pages…",
    doneTitle: "Your pages are ready",
    doneMessage: "The pages you chose are now a new PDF, in their original order.",
    resetLabel: "Extract from another PDF",
  },
} as const;

export function PageSelectTool({ mode }: { mode: "delete" | "extract" }) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [total, setTotal] = useState<number | null>(null);
  const copy = COPY[mode];

  const canRun = selected.size > 0 && (mode === "extract" || (total !== null && selected.size < total));

  return (
    <SinglePdfTool
      start={(file) => {
        const pages = pagesToRanges(selected);
        return mode === "delete" ? startDeletePages(file.id, pages) : startExtractPages(file.id, pages);
      }}
      canRun={canRun}
      sourcePreview={false}
runLabel={copy.runLabel}
      busyLabel={copy.busyLabel}
      doneTitle={copy.doneTitle}
      doneMessage={() => copy.doneMessage}
      resetLabel={copy.resetLabel}
      onFileChange={(file) => {
        setTotal(file?.pages ?? null);
        setSelected(new Set());
      }}
      onReset={() => setSelected(new Set())}
      optionsTitle={mode === "delete" ? "Choose the pages to delete" : "Choose the pages to extract"}
      options={(file, localFile, busy) => (
        <PagePicker
          file={localFile}
          totalPages={file.pages}
          selected={selected}
          onChange={setSelected}
          mode={mode === "delete" ? "delete" : "keep"}
          disabled={busy}
          summary={
            mode === "delete"
              ? selected.size === 0
                ? "Select the pages you want to remove."
                : total !== null && selected.size >= total
                  ? "That would delete every page. Keep at least one."
                  : `${selected.size} page${selected.size === 1 ? "" : "s"} selected · ${(total ?? 0) - selected.size} will remain.`
              : selected.size === 0
                ? "Select the pages you want to keep in the new PDF."
                : `${selected.size} page${selected.size === 1 ? "" : "s"} will be extracted.`
          }
        />
      )}
    />
  );
}