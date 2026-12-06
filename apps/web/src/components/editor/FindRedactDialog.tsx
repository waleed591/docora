"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MAX_REDACT_RECTS, describePages } from "@/lib/editor/redact";
import {
  PRESETS,
  buildRegex,
  findInItems,
  type PresetId,
  type SearchQuery,
  type TextItem,
} from "@/lib/editor/search-redact";
import type { Rect4 } from "@/lib/editor/types";
import type { PreviewDocument } from "@/lib/pdf/preview-document";

export interface FoundOnPage {
  page: number;
  rect: Rect4;
  text: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "scanning"; page: number }
  | { kind: "done"; found: FoundOnPage[]; skipped: number[]; truncated: boolean };

interface Props {
  doc: PreviewDocument;
  /** Adds the chosen matches as redactions. Returns a message if they can't be added, or null when they were. */
  onAdd: (found: FoundOnPage[]) => string | null;
  onClose: () => void;
}

const inputClass = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";

export function FindRedactDialog({ doc, onAdd, onClose }: Props) {
  const [mode, setMode] = useState<"text" | PresetId>("text");
  const [text, setText] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const runRef = useRef(0);
  const cache = useRef(new Map<number, { items: TextItem[]; turned: boolean }>());

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      runRef.current += 1; // stops a search that is still running
    };
  }, []);

  const scanning = phase.kind === "scanning";

  async function search() {
    const query: SearchQuery = mode === "text" ? { mode: "text", text, matchCase, wholeWord } : { mode: "preset", preset: mode };
    if (!buildRegex(query)) {
      setError("Type what to look for, or choose one of the presets.");
      return;
    }
    setError(null);
    const run = (runRef.current += 1);
    const found: FoundOnPage[] = [];
    const skipped: number[] = [];
    let truncated = false;
    try {
      for (let page = 1; page <= doc.pageCount; page += 1) {
        if (runRef.current !== run) return;
        setPhase({ kind: "scanning", page });
        let entry = cache.current.get(page);
        if (!entry) {
          entry = await doc.textItems(page);
          cache.current.set(page, entry);
        }
        if (entry.turned || entry.items.length === 0) {
          skipped.push(page);
          continue;
        }
        for (const hit of findInItems(entry.items, query, MAX_REDACT_RECTS - found.length)) {
          found.push({ page, rect: hit.rect, text: hit.text });
        }
        if (found.length >= MAX_REDACT_RECTS) {
          truncated = true;
          break;
        }
      }
    } catch (caught) {
      console.warn("Could not search the document:", caught);
      if (runRef.current === run) {
        setError("The text of this document couldn't be read.");
        setPhase({ kind: "idle" });
      }
      return;
    }
    if (runRef.current !== run) return;
    setChecked(new Set(found.map((_, index) => index)));
    setPhase({ kind: "done", found, skipped, truncated });
  }

  function toggle(index: number) {
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function add() {
    if (phase.kind !== "done") return;
    const message = onAdd(phase.found.filter((_, index) => checked.has(index)));
    if (message) setError(message);
  }

  const done = phase.kind === "done" ? phase : null;
  const pagesWithMatches = done ? new Set(done.found.map((entry) => entry.page)).size : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="find-redact-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <h2 id="find-redact-title" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Search className="h-5 w-5" aria-hidden />
            Find and redact text
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto px-5">
          <div>
            <label htmlFor="find-mode" className="block text-sm font-medium">
              What to find
            </label>
            <select id="find-mode" value={mode} onChange={(event) => setMode(event.target.value as "text" | PresetId)} className={`${inputClass} mt-1.5`}>
              <option value="text">A word or phrase</option>
              {PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            {mode !== "text" && <p className="mt-1.5 text-xs text-muted">{PRESETS.find((preset) => preset.id === mode)?.hint}</p>}
          </div>

          {mode === "text" && (
            <>
              <input
                type="text"
                aria-label="Word or phrase to find"
                value={text}
                maxLength={200}
                autoComplete="off"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !scanning) void search();
                }}
                className={inputClass}
              />
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={matchCase} onChange={(event) => setMatchCase(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                  Match case
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={wholeWord} onChange={(event) => setWholeWord(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                  Whole words only
                </label>
              </div>
            </>
          )}

          <button type="button" onClick={() => void search()} disabled={scanning} className={buttonStyles({ size: "sm" })}>
            {scanning ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
            {scanning ? `Searching page ${phase.page} of ${doc.pageCount}…` : "Search all pages"}
          </button>

          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          {done && (
            <div className="space-y-3" aria-live="polite">
              <p className="text-sm">
                {done.found.length === 0
                  ? "No matches found."
                  : `Found ${done.found.length} match${done.found.length === 1 ? "" : "es"} on ${pagesWithMatches} page${pagesWithMatches === 1 ? "" : "s"}.`}
                {done.truncated && ` The limit of ${MAX_REDACT_RECTS} was reached, so there may be more.`}
              </p>

              {done.skipped.length > 0 && (
                <p className="rounded-lg border border-border bg-surface-2 p-3 text-sm">
                  <strong>Not searched:</strong> page{done.skipped.length === 1 ? "" : "s"} {describePages(done.skipped, 15)} have no text layer (scans or pictures
                  of text) or are turned. Anything on them has to be redacted by dragging.
                </p>
              )}

              {done.found.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <button type="button" className={buttonStyles({ variant: "ghost", size: "sm" })} onClick={() => setChecked(new Set(done.found.map((_, index) => index)))}>
                      Tick all
                    </button>
                    <button type="button" className={buttonStyles({ variant: "ghost", size: "sm" })} onClick={() => setChecked(new Set())}>
                      Untick all
                    </button>
                    <span className="text-muted">{checked.size} ticked</span>
                  </div>
                  <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                    {done.found.map((entry, index) => (
                      <li key={index}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2">
                          <input type="checkbox" checked={checked.has(index)} onChange={() => toggle(index)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
                          <span className="w-16 shrink-0 text-muted">Page {entry.page}</span>
                          <span className="min-w-0 truncate font-mono text-xs">{entry.text}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <ul className="list-disc space-y-1 pl-5 pb-1 text-xs text-muted">
            <li>Only text in the file&apos;s text layer is found. No match doesn&apos;t prove the information isn&apos;t there.</li>
            <li>Each black box covers the whole piece of text a match falls in, so it can be wider than the match.</li>
            <li>A match split across two lines isn&apos;t found. Look through the saved file before you share it.</li>
          </ul>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border p-5 pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            Cancel
          </button>
          <button type="button" onClick={add} disabled={!done || checked.size === 0} className={buttonStyles({ size: "sm" })}>
            Add {checked.size > 0 ? checked.size : ""} redaction{checked.size === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}