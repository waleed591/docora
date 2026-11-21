"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { PageGrid } from "@/components/pdf/PageGrid";
import type { PickMode } from "@/components/pdf/PageThumbnail";
import { Field, inputClass } from "@/components/tools/fields";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { pagesToRanges, parsePageList } from "@/lib/pdf/page-ranges";
import type { Rotation } from "@/lib/pdf/preview-document";

interface Props {
  /** The browser's own copy of the chosen file, used only for the preview. */
  file: File | null;
  totalPages: number | null;
  selected: ReadonlySet<number>;
  onChange: (next: Set<number>) => void;
  mode: Exclude<PickMode, "view">;
  rotation?: Rotation;
  emptyMeansAll?: boolean;
  disabled?: boolean;
  summary: React.ReactNode;
}

export function PagePicker({
  file,
  totalPages,
  selected,
  onChange,
  mode,
  rotation = 0,
  emptyMeansAll = false,
  disabled = false,
  summary,
}: Props) {
  const state = usePdfDocument(file);

  if (state.status === "ready") {
    return (
      <div className="space-y-3">
        <PageGrid
          doc={state.doc}
          selected={selected}
          onChange={onChange}
          mode={mode}
          rotation={rotation}
          emptyMeansAll={emptyMeansAll}
          disabled={disabled}
        />
        <p className="text-sm text-muted" aria-live="polite">
          {summary}
        </p>
      </div>
    );
  }

  if (state.status === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
        Preparing page previews…
      </p>
    );
  }

  return (
    <TypedPages
      notice={state.status === "error" ? state.message : null}
      selected={selected}
      totalPages={totalPages}
      onChange={onChange}
      disabled={disabled}
      summary={summary}
    />
  );
}

/** The fallback when previews are unavailable: the page numbers are typed instead. */
function TypedPages({
  notice,
  selected,
  totalPages,
  onChange,
  disabled,
  summary,
}: {
  notice: string | null;
  selected: ReadonlySet<number>;
  totalPages: number | null;
  onChange: (next: Set<number>) => void;
  disabled: boolean;
  summary: React.ReactNode;
}) {
  const [text, setText] = useState(() => pagesToRanges(selected));
  const [invalid, setInvalid] = useState(false);

  function handle(value: string) {
    setText(value);
    const parsed = totalPages ? parsePageList(value, totalPages) : null;
    setInvalid(parsed === null);
    onChange(parsed ?? new Set());
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
        <p className="text-muted">
          Page previews aren&apos;t available for this file, so type the page numbers instead.
          {notice ? <span className="block text-xs">Reason: {notice}</span> : null}
        </p>
      </div>
      <Field
        id="typed-pages"
        label="Pages"
        hint={invalid ? "Enter pages like 1-3, 5, within the length of the document." : `This document has ${totalPages ?? "an unknown number of"} pages.`}
      >
        <input
          id="typed-pages"
          type="text"
          value={text}
          onChange={(e) => handle(e.target.value)}
          disabled={disabled}
          autoComplete="off"
          placeholder="1-3, 5"
          className={inputClass}
        />
      </Field>
      <p className="text-sm text-muted" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}