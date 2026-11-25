"use client";

import { useEffect, useMemo, useState } from "react";
import type { PageSize } from "@/lib/editor/types";
import type { PreviewDocument } from "@/lib/pdf/preview-document";

const CHUNK = 25;
const FALLBACK: PageSize = { width: 595, height: 842 };
const NONE: PageSize[] = [];

/**
 * The size of every page, in PDF points. They are read in batches in the background, so a long document opens at
 * once. Pages not read yet use the size of the first page.
 */
export function usePageSizes(doc: PreviewDocument | null): { sizes: PageSize[]; loaded: number } {
  const [state, setState] = useState<{ doc: PreviewDocument; known: PageSize[] } | null>(null);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      const known: PageSize[] = [];
      for (let start = 1; start <= doc.pageCount; start += CHUNK) {
        const end = Math.min(doc.pageCount, start + CHUNK - 1);
        const batch = await Promise.all(Array.from({ length: end - start + 1 }, (_, index) => doc.pageSize(start + index)));
        if (cancelled) return;
        known.push(...batch);
        setState({ doc, known: [...known] });
      }
    })().catch((error: unknown) => console.warn("Could not read the page sizes:", error));
    return () => {
      cancelled = true;
    };
  }, [doc]);

  const known = doc && state?.doc === doc ? state.known : NONE;
  return useMemo(() => {
    const count = doc?.pageCount ?? 0;
    const fallback = known[0] ?? FALLBACK;
    return { sizes: Array.from({ length: count }, (_, index) => known[index] ?? fallback), loaded: known.length };
  }, [doc, known]);
}