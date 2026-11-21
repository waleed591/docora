"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { PageThumbnail, type PickMode } from "@/components/pdf/PageThumbnail";
import type { PreviewDocument, Rotation } from "@/lib/pdf/preview-document";

interface Props {
  doc: PreviewDocument;
  selected: ReadonlySet<number>;
  onChange: (next: Set<number>) => void;
  mode: Exclude<PickMode, "view">;
  /** Preview rotation shown on the selected pages (or on every page when nothing is selected and emptyMeansAll is set). */
  rotation?: Rotation;
  emptyMeansAll?: boolean;
  disabled?: boolean;
}

export function PageGrid({ doc, selected, onChange, mode, rotation = 0, emptyMeansAll = false, disabled = false }: Props) {
  const pages = useMemo(() => Array.from({ length: doc.pageCount }, (_, index) => index + 1), [doc]);

  // The toggle handler stays the same between renders, so thumbnails that did not change are not redrawn.
  const selectedRef = useRef(selected);
  const onChangeRef = useRef(onChange);
  const anchorRef = useRef<number | null>(null);
  useEffect(() => {
    selectedRef.current = selected;
    onChangeRef.current = onChange;
  });

  const toggle = useCallback((page: number, shiftKey: boolean) => {
    const current = selectedRef.current;
    const next = new Set(current);
    if (shiftKey && anchorRef.current !== null) {
      const from = Math.min(anchorRef.current, page);
      const to = Math.max(anchorRef.current, page);
      const turnOn = !current.has(page);
      for (let p = from; p <= to; p += 1) {
        if (turnOn) next.add(p);
        else next.delete(p);
      }
    } else if (next.has(page)) {
      next.delete(page);
    } else {
      next.add(page);
    }
    anchorRef.current = page;
    onChangeRef.current(next);
  }, []);

  function selectAll() {
    onChange(new Set(pages));
  }

  function clear() {
    anchorRef.current = null;
    onChange(new Set());
  }

  function invert() {
    onChange(new Set(pages.filter((p) => !selected.has(p))));
  }

  const rotationFor = (page: number): Rotation => {
    if (rotation === 0) return 0;
    if (selected.size === 0) return emptyMeansAll ? rotation : 0;
    return selected.has(page) ? rotation : 0;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={selectAll} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          Select all
        </button>
        <button type="button" onClick={invert} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          Invert
        </button>
        <button type="button" onClick={clear} disabled={disabled || selected.size === 0} className={buttonStyles({ variant: "ghost", size: "sm" })}>
          Clear
        </button>
        <span className="text-xs text-muted">Click pages to select them. Shift-click selects a range.</span>
      </div>

      <div
        role="group"
        aria-label="Pages of your PDF"
        className="grid max-h-[30rem] grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3 overflow-y-auto p-1"
      >
        {pages.map((page) => (
          <PageThumbnail
            key={page}
            doc={doc}
            pageNumber={page}
            rotation={rotationFor(page)}
            selected={selected.has(page)}
            mode={mode}
            disabled={disabled}
            onToggle={toggle}
          />
        ))}
      </div>
    </div>
  );
}