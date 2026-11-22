"use client";

import { useEffect, useState } from "react";

const MAX_SHOWN = 8;

interface Info {
  base: string;
  pages: number;
}

interface Failure {
  base: string;
  reason: string;
}

/** One small page image, rendered by the server from the actual result file. */
function Tile({ src, page }: { src: string; page: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <div>
      <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-surface-2">
        {broken ? (
          <p className="absolute inset-0 flex items-center justify-center p-1 text-center text-xs text-muted">
            Can&apos;t preview
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={`Page ${page} of the result`}
            loading="lazy"
            onError={() => setBroken(true)}
            className="absolute inset-0 h-full w-full bg-white object-contain p-1"
          />
        )}
      </div>
      <p className="mt-1 text-center text-xs text-muted">Page {page}</p>
    </div>
  );
}

/**
 * Thumbnails of the actual file the server produced, so what you see is what you download.
 * The server draws each page as a small image, so the browser never has to fetch the whole PDF.
 * If the preview can't be made it says so; the Download button always works.
 */
export function PdfResultPreview({ url }: { url: string }) {
  const base = url.replace(/\/download$/, "");
  const [info, setInfo] = useState<Info | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${base}/thumbnails`)
      .then((response) =>
        response.ok ? response.json() : Promise.reject(new Error(`the server answered ${response.status}`)),
      )
      .then((data: { pages: number }) => {
        if (!cancelled) setInfo({ base, pages: data.pages });
      })
      .catch((error: unknown) => {
        console.warn("Result preview: could not load the page count:", base, error);
        if (cancelled) return;
        const what = error instanceof Error ? `${error.name}: ${error.message}` : "the preview could not be loaded";
        setFailure({ base, reason: `${what} while requesting ${base}/thumbnails` });
      });
    return () => {
      cancelled = true;
    };
  }, [base]);

  const current = info && info.base === base ? info : null;
  const failed = failure && failure.base === base ? failure.reason : null;

  if (failed) {
    return (
      <p className="mt-6 break-words text-sm text-muted">
        A preview of the result couldn&apos;t be shown ({failed}). Your file is ready to download.
      </p>
    );
  }
  if (!current) {
    return <p className="mt-6 text-sm text-muted">Loading a preview of your result…</p>;
  }

  const shown = Math.min(current.pages, MAX_SHOWN);

  return (
    <div className="mt-6 text-left">
      <p className="text-sm font-medium">
        Preview of your result · {current.pages} page{current.pages === 1 ? "" : "s"}
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {Array.from({ length: shown }, (_, index) => index + 1).map((page) => (
          <Tile key={page} page={page} src={`${base}/thumbnails/${page}`} />
        ))}
      </div>
      {current.pages > shown && (
        <p className="mt-2 text-xs text-muted">+ {current.pages - shown} more pages in the download.</p>
      )}
    </div>
  );
}