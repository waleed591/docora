"use client";

import { useEffect, useState } from "react";

const MAX_SHOWN = 8;

interface Entry {
  index: number;
  name: string;
}

type Outcome =
  | { base: string; status: "ready"; images: Entry[] }
  | { base: string; status: "hidden" }
  | { base: string; status: "failed"; reason: string };

function Tile({ src, name }: { src: string; name: string }) {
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
            alt={name}
            loading="lazy"
            onError={() => setBroken(true)}
            className="absolute inset-0 h-full w-full object-contain p-1"
          />
        )}
      </div>
      <p className="mt-1 truncate text-center text-xs text-muted" title={name}>
        {name}
      </p>
    </div>
  );
}

/**
 * The actual images a tool produced (one image, or the images inside its ZIP). A ZIP that holds something else,
 * such as PDFs, simply shows no preview.
 */
export function ImageResultPreview({ url }: { url: string }) {
  const base = url.replace(/\/download$/, "");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${base}/images`);
        if (response.ok) {
          const data = (await response.json()) as { images: Entry[] };
          if (!cancelled) setOutcome({ base, status: "ready", images: data.images });
          return;
        }
        const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
        if (response.status === 400 && body?.error?.code === "not_previewable") {
          if (!cancelled) setOutcome({ base, status: "hidden" });
          return;
        }
        throw new Error(`the server answered ${response.status}`);
      } catch (error) {
        console.warn("Result preview: could not load the images:", base, error);
        if (cancelled) return;
        const what = error instanceof Error ? `${error.name}: ${error.message}` : "the preview could not be loaded";
        setOutcome({ base, status: "failed", reason: `${what} while requesting ${base}/images` });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);

  const current = outcome && outcome.base === base ? outcome : null;
  if (current?.status === "hidden") return null;
  if (current?.status === "failed") {
    return (
      <p className="mt-6 break-words text-sm text-muted">
        A preview of the result couldn&apos;t be shown ({current.reason}). Your file is ready to download.
      </p>
    );
  }
  if (!current) return <p className="mt-6 text-sm text-muted">Loading a preview of your result…</p>;

  const shown = current.images.slice(0, MAX_SHOWN);
  return (
    <div className="mt-6 text-left">
      <p className="text-sm font-medium">
        Preview of your result · {current.images.length} image{current.images.length === 1 ? "" : "s"}
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {shown.map((image) => (
          <Tile key={image.index} src={`${base}/images/${image.index}`} name={image.name} />
        ))}
      </div>
      {current.images.length > shown.length && (
        <p className="mt-2 text-xs text-muted">+ {current.images.length - shown.length} more images in the download.</p>
      )}
    </div>
  );
}