"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePlus2,
  Loader2,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import { Field, inputClass } from "@/components/tools/fields";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { ResultCard } from "@/components/tools/ResultCard";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { usePdfDocuments } from "@/hooks/usePdfDocuments";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startAssemble, type AssembleItem } from "@/lib/assemble-api";
import { cn } from "@/lib/cn";
import { canRedo, canUndo, commit, createHistory, mapAll, redo, undo, type History } from "@/lib/history";
import {
  duplicatePages,
  insertBlankAfter,
  moveBlockBy,
  moveBlockTo,
  moveBlockToPosition,
  removePages,
  rotatePages,
  type BlankSize,
  type SequencePage,
} from "@/lib/pdf/sequence";

const NOOP = () => {};

let counter = 0;
const newKey = (prefix: string) => `${prefix}#${(counter += 1)}`;

function ToolButton({
  icon: Icon,
  label,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
}

function BlankTile({ size, label }: { size: BlankSize; label: string }) {
  return (
    <div>
      <div className="flex aspect-[3/4] items-center justify-center rounded-lg border border-dashed border-border bg-white p-2 text-center text-xs text-neutral-500">
        Blank page
        <br />
        {size === "match" ? "(matches neighbour)" : size.toUpperCase()}
      </div>
      <p className="mt-1.5 truncate text-center text-xs text-muted">{label}</p>
    </div>
  );
}

export function OrganizeTool() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [local, setLocal] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [history, setHistory] = useState<History<SequencePage[]>>(() => createHistory<SequencePage[]>([]));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [blankSize, setBlankSize] = useState<BlankSize>("match");
  const [position, setPosition] = useState("");
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const known = useRef(new Set<string>());
  const anchor = useRef<string | null>(null);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const pages = history.present;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        setHistory((current) => undo(current));
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        setHistory((current) => redo(current));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function handleUploads(state: ReadyState) {
    setFiles(state.files);
    setLocal(state.sources ?? []);
    setUploading(state.uploading);

    const present = new Set(state.files.map((file) => file.id));
    const gone = [...known.current].filter((id) => !present.has(id));
    const added: SequencePage[] = [];
    for (const file of state.files) {
      if (known.current.has(file.id)) continue;
      known.current.add(file.id);
      for (let page = 1; page <= (file.pages ?? 0); page += 1) {
        added.push({ key: `${file.id}:${page}`, docId: file.id, page, rotation: 0 });
      }
    }
    gone.forEach((id) => known.current.delete(id));
    if (gone.length === 0 && added.length === 0) return;

    // A file arriving or leaving is not an edit to undo, so it is applied to every step of the history.
    const goneSet = new Set(gone);
    setHistory((current) =>
      mapAll(current, (list) => [...list.filter((page) => page.blank !== undefined || !goneSet.has(page.docId)), ...added]),
    );
  }

  const sources = useMemo(() => {
    const map = new Map<string, Blob>();
    files.forEach((file, index) => {
      const source = local[index];
      if (source) map.set(file.id, source);
    });
    return map;
  }, [files, local]);
  const names = useMemo(() => new Map(files.map((file) => [file.id, file.name.replace(/\.pdf$/i, "")])), [files]);
  const { docs, errors } = usePdfDocuments(sources);

  const selection = useMemo(
    () => new Set(pages.filter((page) => selected.has(page.key)).map((page) => page.key)),
    [pages, selected],
  );
  const hasSelection = selection.size > 0;

  function edit(change: (all: SequencePage[], keys: ReadonlySet<string>) => SequencePage[]) {
    setHistory((current) => commit(current, change(current.present, selection)));
  }

  function toggle(key: string, shiftKey: boolean) {
    const next = new Set(selection);
    const from = anchor.current === null ? -1 : pages.findIndex((page) => page.key === anchor.current);
    if (shiftKey && from >= 0) {
      const to = pages.findIndex((page) => page.key === key);
      const turnOn = !selection.has(key);
      for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) {
        if (turnOn) next.add(pages[i].key);
        else next.delete(pages[i].key);
      }
    } else if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    anchor.current = key;
    setSelected(next);
  }

  function selectFromFile(docId: string) {
    setSelected(new Set(pages.filter((page) => page.docId === docId).map((page) => page.key)));
  }

  function moveToPosition() {
    const target = Number(position);
    if (Number.isInteger(target) && target >= 1) edit((all, keys) => moveBlockToPosition(all, keys, target));
  }

  function handleDrop(targetKey: string) {
    if (dragKey) {
      const moving = selection.has(dragKey) ? selection : new Set([dragKey]);
      edit((all) => moveBlockTo(all, moving, targetKey));
    }
    setDragKey(null);
  }

  const realCount = pages.filter((page) => page.blank === undefined).length;
  const canExport = realCount >= 1 && !uploading && !busy;

  function exportPdf() {
    const items: AssembleItem[] = pages.map((page) =>
      page.blank !== undefined
        ? { blank: page.blank, rotation: 0 }
        : { file_id: page.docId, page: page.page, rotation: page.rotation },
    );
    void run(() => startAssemble(items), { queued: "Waiting in the queue…", running: "Building your PDF…" });
  }

  function startOver() {
    reset();
    known.current.clear();
    setHistory(createHistory<SequencePage[]>([]));
    setSelected(new Set());
    setUploaderKey((key) => key + 1);
  }

  if (phase.kind === "done") {
    return (
      <ResultCard
        title="Your PDF is ready"
        message={`${pages.length} page${pages.length === 1 ? "" : "s"} in the new order.`}
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "organized.pdf"}`}
        resetLabel="Organize another PDF"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MultiFileUpload
        key={uploaderKey}
        onChange={handleUploads}
        accept=".pdf,application/pdf"
        prompt="Drag and drop your PDF here. Add more PDFs to bring in pages from them."
        disabled={busy}
      />

      {pages.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Pages">
          <div className="flex flex-wrap items-center gap-2">
            <ToolButton icon={Undo2} label="Undo" onClick={() => setHistory((current) => undo(current))} disabled={busy || !canUndo(history)} />
            <ToolButton icon={Redo2} label="Redo" onClick={() => setHistory((current) => redo(current))} disabled={busy || !canRedo(history)} />
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
            <ToolButton icon={RotateCcw} label="Rotate left" onClick={() => edit((all, keys) => rotatePages(all, keys, 270))} disabled={busy || !hasSelection} />
            <ToolButton icon={RotateCw} label="Rotate right" onClick={() => edit((all, keys) => rotatePages(all, keys, 90))} disabled={busy || !hasSelection} />
            <ToolButton icon={Copy} label="Duplicate" onClick={() => edit((all, keys) => duplicatePages(all, keys, () => newKey("copy")))} disabled={busy || !hasSelection} />
            <ToolButton
              icon={Trash2}
              label="Delete"
              onClick={() => {
                edit((all, keys) => removePages(all, keys));
                setSelected(new Set());
              }}
              disabled={busy || !hasSelection}
            />
            <ToolButton icon={ArrowLeft} label="Earlier" onClick={() => edit((all, keys) => moveBlockBy(all, keys, -1))} disabled={busy || !hasSelection} />
            <ToolButton icon={ArrowRight} label="Later" onClick={() => edit((all, keys) => moveBlockBy(all, keys, 1))} disabled={busy || !hasSelection} />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-end gap-2">
              <Field id="blank-size" label="Blank page size">
                <select id="blank-size" value={blankSize} onChange={(e) => setBlankSize(e.target.value as BlankSize)} className={inputClass}>
                  <option value="match">Same as the page before</option>
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                </select>
              </Field>
              <ToolButton
                icon={FilePlus2}
                label={hasSelection ? "Insert blank after selection" : "Insert blank at the end"}
                onClick={() => edit((all, keys) => insertBlankAfter(all, keys, blankSize, newKey("blank")))}
                disabled={busy}
              />
            </div>
            <div className="flex items-end gap-2">
              <Field id="move-to" label="Move selected pages to position">
                <input
                  id="move-to"
                  type="number"
                  min={1}
                  max={pages.length}
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  className={cn(inputClass, "w-28")}
                />
              </Field>
              <ToolButton icon={ArrowRight} label="Move" onClick={moveToPosition} disabled={busy || !hasSelection || position === ""} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Select:</span>
            <button type="button" className={buttonStyles({ variant: "ghost", size: "sm" })} onClick={() => setSelected(new Set(pages.map((page) => page.key)))}>
              All
            </button>
            <button type="button" className={buttonStyles({ variant: "ghost", size: "sm" })} onClick={() => setSelected(new Set())}>
              None
            </button>
            {files.length > 1 &&
              files.map((file) => (
                <button key={file.id} type="button" className={buttonStyles({ variant: "ghost", size: "sm" })} onClick={() => selectFromFile(file.id)}>
                  Pages from {file.name.replace(/\.pdf$/i, "")}
                </button>
              ))}
          </div>

          <p className="text-xs text-muted">
            {pages.length} page{pages.length === 1 ? "" : "s"} · {selection.size} selected. Click to select, shift-click for a range, drag to
            move (a selected group moves together). To replace a page: add the new PDF, move its page into position, then delete the old one.
          </p>

          <ul className="grid max-h-[36rem] grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3 overflow-y-auto p-1">
            {pages.map((page, index) => {
              const isSelected = selection.has(page.key);
              const doc = docs.get(page.docId);
              const label = page.blank !== undefined ? `${index + 1}` : `${index + 1} · ${names.get(page.docId) ?? "File"} p${page.page}`;
              return (
                <li
                  key={page.key}
                  role="checkbox"
                  aria-checked={isSelected}
                  aria-label={`Page ${index + 1}`}
                  tabIndex={0}
                  draggable={!busy}
                  onClick={(e) => toggle(page.key, e.shiftKey)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      toggle(page.key, e.shiftKey);
                    }
                  }}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", page.key);
                    setDragKey(page.key);
                  }}
                  onDragOver={(e) => {
                    if (dragKey) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(page.key);
                  }}
                  onDragEnd={() => setDragKey(null)}
                  className={cn(
                    "relative cursor-pointer rounded-lg",
                    isSelected && "ring-2 ring-accent",
                    dragKey === page.key && "opacity-40",
                  )}
                >
                  {page.blank !== undefined ? (
                    <BlankTile size={page.blank} label={label} />
                  ) : doc ? (
                    <PageThumbnail
                      doc={doc}
                      pageNumber={page.page}
                      rotation={page.rotation}
                      selected={false}
                      mode="view"
                      disabled={false}
                      onToggle={NOOP}
                      label={label}
                    />
                  ) : (
                    <div>
                      <div
                        className={cn(
                          "flex aspect-[3/4] items-center justify-center rounded-lg border border-border bg-surface-2 p-2 text-center text-xs text-muted",
                          !errors.has(page.docId) && "animate-pulse motion-reduce:animate-none",
                        )}
                      >
                        {errors.has(page.docId) ? "Can't preview this file" : null}
                      </div>
                      <p className="mt-1.5 truncate text-center text-xs text-muted">{label}</p>
                    </div>
                  )}
                  {isSelected && (
                    <span aria-hidden className="absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border border-accent bg-accent text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div aria-live="polite">
        {phase.kind === "failed" && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
            <p>{phase.message}</p>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-3">
        {busy ? (
          <div className="flex flex-col items-center gap-3">
            <p className="flex items-center gap-2 text-sm font-medium" role="status">
              <Loader2 className="h-4 w-4 animate-spin text-accent-text motion-reduce:animate-none" aria-hidden />
              {phase.label}
            </p>
            <button type="button" onClick={reset} className={buttonStyles({ variant: "ghost", size: "sm" })}>
              Stop waiting
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={exportPdf} disabled={!canExport} className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}>
              {phase.kind === "failed" ? "Try again" : "Create PDF"}
            </button>
            <p className="text-sm text-muted">
              {files.length === 0
                ? "Add a PDF to get started."
                : uploading
                  ? "Waiting for uploads to finish…"
                  : realCount === 0
                    ? "Keep at least one page from your documents."
                    : `${pages.length} page${pages.length === 1 ? "" : "s"} will be in the new PDF.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}