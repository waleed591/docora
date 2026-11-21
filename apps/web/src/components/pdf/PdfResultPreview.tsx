"use client";

import { useEffect, useState } from "react";
import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import { usePdfDocument } from "@/hooks/usePdfDocument";

const MAX_SHOWN = 8;
const NOOP = () => {};

/**
 * A strip of thumbnails taken from the actual file the server produced, so what you see is what you download.
 * If the preview can't be made it says so; the Download button always works.
 */
export function PdfResultPreview({ url }: { url: string }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("the result could not be fetched"))))
      .then((data) => {
        if (!cancelled) setBlob(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const state = usePdfDocument(blob);

  if (failed || state.status === "error") {
    const reason = failed ? "the result could not be fetched" : state.status === "error" ? state.message : "";
    return (
      <p className="mt-6 text-sm text-muted">
        A preview of the result couldn&apos;t be shown{reason ? ` (${reason})` : ""}. Your file is ready to download.
      </p>
    );
  }
  if (state.status !== "ready") {
    return <p className="mt-6 text-sm text-muted">Loading a preview of your result…</p>;
  }

  const { doc } = state;
  const shown = Math.min(doc.pageCount, MAX_SHOWN);

  return (
    <div className="mt-6 text-left">
      <p className="text-sm font-medium">
        Preview of your result · {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}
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
        <p className="mt-2 text-xs text-muted">+ {doc.pageCount - shown} more pages in the download.</p>
      )}
    </div>
  );
}