"use client";

import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import { usePdfDocument } from "@/hooks/usePdfDocument";

const MAX_SHOWN = 8;
const NOOP = () => {};

/** A strip of thumbnails of the document you just added, so you can see it before choosing options. */
export function PdfSourcePreview({ file }: { file: File }) {
  const state = usePdfDocument(file);

  if (state.status === "error") {
    return <p className="text-sm text-muted">A preview isn&apos;t available for this file ({state.message}).</p>;
  }
  if (state.status !== "ready") {
    return <p className="text-sm text-muted">Preparing a preview of your document…</p>;
  }

  const { doc } = state;
  const shown = Math.min(doc.pageCount, MAX_SHOWN);

  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <p className="text-sm font-semibold">
        Your document · {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {Array.from({ length: shown }, (_, index) => index + 1).map((page) => (
          <PageThumbnail
            key={page}
            doc={doc}
            pageNumber={page}
            rotation={0}
            selected={false}
            mode="view"
            disabled={false}
            onToggle={NOOP}
          />
        ))}
      </div>
      {doc.pageCount > shown && (
        <p className="mt-2 text-xs text-muted">+ {doc.pageCount - shown} more pages not shown here.</p>
      )}
    </div>
  );
}