"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

interface Props {
  /** Builds the preview for one page. Called after a short pause whenever the options or the page change. */
  load: (page: number, signal: AbortSignal) => Promise<Blob>;
  /** Changes whenever an option that affects the preview changes. */
  requestKey: string;
  pages: number;
  enabled?: boolean;
  caption: string;
  idleMessage?: string;
}

interface View {
  url: string | null;
  error: string | null;
  loading: boolean;
}

export function LivePreview({ load, requestKey, pages, enabled = true, caption, idleMessage }: Props) {
  const [page, setPage] = useState(1);
  const [view, setView] = useState<View>({ url: null, error: null, loading: false });
  const loadRef = useRef(load);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setView((previous) => ({ ...previous, loading: true, error: null }));
      loadRef
        .current(page, controller.signal)
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;
          setView({ url, error: null, loading: false });
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setView((previous) => ({
            ...previous,
            loading: false,
            error: error instanceof Error ? error.message : "The preview couldn't be created.",
          }));
        });
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, page, enabled]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const stepperButton =
    "rounded-md p-1 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{caption}</p>
        {pages > 1 && (
          <div className="flex items-center gap-1 text-xs text-muted">
            <button
              type="button"
              className={stepperButton}
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span aria-live="polite">
              Page {page} of {pages}
            </span>
            <button
              type="button"
              className={stepperButton}
              disabled={page >= pages}
              onClick={() => setPage((current) => Math.min(pages, current + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      <div className="relative mx-auto flex min-h-48 max-w-sm items-center justify-center rounded-xl border border-border bg-surface-2 p-2">
        {enabled && view.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={view.url}
            alt={`Preview of page ${page}`}
            className={cn("max-h-[28rem] w-auto max-w-full bg-white shadow-sm", view.loading && "opacity-60")}
          />
        )}
        {!enabled && <p className="p-4 text-center text-sm text-muted">{idleMessage ?? "Choose your options to see a preview."}</p>}
        {enabled && !view.url && !view.error && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
            Drawing the preview…
          </p>
        )}
        {enabled && view.error && <p className="p-4 text-center text-sm text-red-600 dark:text-red-400">{view.error}</p>}
        {enabled && view.loading && view.url && (
          <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted motion-reduce:animate-none" aria-hidden />
        )}
      </div>
    </div>
  );
}