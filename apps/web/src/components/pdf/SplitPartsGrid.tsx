"use client";

import { Scissors } from "lucide-react";
import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import type { PreviewDocument } from "@/lib/pdf/preview-document";
import { cn } from "@/lib/cn";

const NOOP = () => {};

interface Props {
  doc: PreviewDocument;
  /** Which part each page belongs to (0 for the first), or null if it is left out. */
  partFor: (page: number) => number | null;
  cuts?: ReadonlySet<number>;
  onToggleCut?: (page: number) => void;
  disabled?: boolean;
}

export function SplitPartsGrid({ doc, partFor, cuts, onToggleCut, disabled = false }: Props) {
  const pages = Array.from({ length: doc.pageCount }, (_, index) => index + 1);

  return (
    <ul
      aria-label="Pages of your PDF, coloured by the part they will end up in"
      className="grid max-h-[32rem] grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3 overflow-y-auto p-1"
    >
      {pages.map((page) => {
        const part = partFor(page);
        const cutHere = cuts?.has(page) ?? false;
        return (
          <li key={page}>
            <PageThumbnail
              doc={doc}
              pageNumber={page}
              rotation={0}
              selected={false}
              mode="view"
              disabled={false}
              onToggle={NOOP}
              tone={part}
              dimmed={part === null}
              label={part === null ? `Page ${page} · left out` : `Page ${page} · part ${part + 1}`}
            />
            {onToggleCut && page < doc.pageCount && (
              <button
                type="button"
                aria-pressed={cutHere}
                disabled={disabled}
                onClick={() => onToggleCut(page)}
                className={cn(
                  "mt-1 flex w-full items-center justify-center gap-1 rounded-md border px-1 py-1 text-xs transition-colors disabled:opacity-50",
                  cutHere
                    ? "border-red-500 bg-red-500/10 text-red-600 dark:text-red-400"
                    : "border-border text-muted hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <Scissors className="h-3 w-3" aria-hidden />
                {cutHere ? "Cut after" : "Cut here"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}