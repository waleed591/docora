"use client";

import { useEffect, useRef, useState } from "react";
import { PreviewDocument } from "@/lib/pdf/preview-document";

export interface PdfDocuments {
  docs: ReadonlyMap<string, PreviewDocument>;
  errors: ReadonlyMap<string, string>;
}

/**
 * Keeps one preview document open per source. A source is opened when it first appears and closed when it
 * disappears. The map's keys are whatever the caller uses to tell sources apart.
 */
export function usePdfDocuments(sources: ReadonlyMap<string, Blob>): PdfDocuments {
  const [opened, setOpened] = useState<ReadonlyMap<string, PreviewDocument>>(new Map());
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map());
  const live = useRef(new Map<string, PreviewDocument>());
  const pending = useRef(new Set<string>());
  const wanted = useRef<ReadonlySet<string>>(new Set());

  useEffect(() => {
    wanted.current = new Set(sources.keys());

    for (const [id, doc] of [...live.current]) {
      if (!wanted.current.has(id)) {
        doc.destroy();
        live.current.delete(id);
      }
    }

    for (const [id, blob] of sources) {
      if (live.current.has(id) || pending.current.has(id)) continue;
      pending.current.add(id);
      PreviewDocument.open(blob)
        .then((doc) => {
          pending.current.delete(id);
          if (!wanted.current.has(id)) {
            doc.destroy();
            return;
          }
          live.current.set(id, doc);
          setOpened((previous) => new Map(previous).set(id, doc));
        })
        .catch((error: unknown) => {
          pending.current.delete(id);
          console.warn("PDF preview unavailable:", error);
          const message = error instanceof Error ? error.message : "The preview could not be created.";
          setFailed((previous) => new Map(previous).set(id, message));
        });
    }
  }, [sources]);

  useEffect(() => {
    const held = live.current;
    return () => {
      for (const doc of held.values()) doc.destroy();
      held.clear();
    };
  }, []);

  // Only documents for sources that are still present are handed out.
  const docs = new Map<string, PreviewDocument>();
  for (const [id, doc] of opened) if (sources.has(id)) docs.set(id, doc);
  const errors = new Map<string, string>();
  for (const [id, message] of failed) if (sources.has(id)) errors.set(id, message);

  return { docs, errors };
}