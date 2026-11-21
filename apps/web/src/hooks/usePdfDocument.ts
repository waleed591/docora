"use client";

import { useEffect, useState } from "react";
import { PreviewDocument } from "@/lib/pdf/preview-document";

interface Outcome {
  source: Blob;
  doc: PreviewDocument | null;
  error: string | null;
}

export type PdfDocumentState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; doc: PreviewDocument }
  | { status: "error"; message: string };

/** Opens a PDF for previewing, and closes it again when the file changes or the screen goes away. */
export function usePdfDocument(source: Blob | null): PdfDocumentState {
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    let opened: PreviewDocument | null = null;

    PreviewDocument.open(source)
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        opened = doc;
        setOutcome({ source, doc, error: null });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn("PDF preview unavailable:", error);
        setOutcome({
          source,
          doc: null,
          error: error instanceof Error ? error.message : "The preview could not be created.",
        });
      });

    return () => {
      cancelled = true;
      opened?.destroy();
    };
  }, [source]);

  if (!source) return { status: "idle" };
  if (!outcome || outcome.source !== source) return { status: "loading" };
  if (outcome.doc) return { status: "ready", doc: outcome.doc };
  return { status: "error", message: outcome.error ?? "The preview could not be created." };
}