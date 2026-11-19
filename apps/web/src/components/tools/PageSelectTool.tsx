"use client";

import { useState } from "react";
import { Field, inputClass, pagesLabel } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startDeletePages, startExtractPages } from "@/lib/api";

const COPY = {
  delete: {
    runLabel: "Delete pages",
    busyLabel: "Deleting pages…",
    doneTitle: "The pages are deleted",
    doneMessage: "Your PDF is ready without those pages.",
    resetLabel: "Edit another PDF",
    fieldLabel: "Pages to delete",
    placeholder: "2, 5-7",
  },
  extract: {
    runLabel: "Extract pages",
    busyLabel: "Extracting pages…",
    doneTitle: "Your pages are ready",
    doneMessage: "The pages you chose are now a new PDF, in their original order.",
    resetLabel: "Extract from another PDF",
    fieldLabel: "Pages to extract",
    placeholder: "1-3, 8",
  },
} as const;

export function PageSelectTool({ mode }: { mode: "delete" | "extract" }) {
  const [pages, setPages] = useState("");
  const copy = COPY[mode];

  return (
    <SinglePdfTool
      start={(file) => (mode === "delete" ? startDeletePages(file.id, pages) : startExtractPages(file.id, pages))}
      canRun={pages.trim().length > 0}
      runLabel={copy.runLabel}
      busyLabel={copy.busyLabel}
      doneTitle={copy.doneTitle}
      doneMessage={() => copy.doneMessage}
      resetLabel={copy.resetLabel}
      onReset={() => setPages("")}
      options={(file) => (
        <Field
          id="page-select"
          label={copy.fieldLabel}
          hint={`This document has ${pagesLabel(file.pages)}. Separate pages and ranges with commas.`}
        >
          <input
            id="page-select"
            type="text"
            value={pages}
            onChange={(e) => setPages(e.target.value)}
            placeholder={copy.placeholder}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
      )}
    />
  );
}