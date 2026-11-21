"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, RotateCw, X } from "lucide-react";
import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { ResultCard } from "@/components/tools/ResultCard";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { usePdfDocuments } from "@/hooks/usePdfDocuments";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startAssemble } from "@/lib/assemble-api";
import { cn } from "@/lib/cn";
import {
  EMPTY_SEQUENCE,
  movePage,
  movePageTo,
  reconcileSequence,
  removePage,
  rotatePage,
  type SequenceState,
} from "@/lib/pdf/sequence";

const NOOP = () => {};

const iconButton =
  "rounded-md p-1 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

export function MergeTool() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [local, setLocal] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sequence, setSequence] = useState<SequenceState>(EMPTY_SEQUENCE);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";

  function handleUploads(state: ReadyState) {
    setFiles(state.files);
    setLocal(state.sources ?? []);
    setUploading(state.uploading);
    setSequence((previous) =>
      reconcileSequence(
        previous,
        state.files.map((file) => ({ id: file.id, pages: file.pages ?? 0 })),
      ),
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

  function update(change: (pages: SequenceState["pages"]) => SequenceState["pages"]) {
    setSequence((previous) => ({ ...previous, pages: change(previous.pages) }));
  }

  function handleDrop(targetKey: string) {
    if (draggingKey) update((pages) => movePageTo(pages, draggingKey, targetKey));
    setDraggingKey(null);
  }

  const count = sequence.pages.length;
  const canMerge = files.length >= 2 && count >= 1 && !uploading && !busy;

  function merge() {
    void run(
      () =>
        startAssemble(
          sequence.pages.map((page) => ({ file_id: page.docId, page: page.page, rotation: page.rotation })),
        ),
      { queued: "Waiting in the queue…", running: "Merging your files…" },
    );
  }

  function startOver() {
    reset();
    setSequence(EMPTY_SEQUENCE);
    setUploaderKey((key) => key + 1);
  }

  if (phase.kind === "done") {
    const { job } = phase;
    return (
      <ResultCard
        title="Your PDF is ready"
        message={`${count} page${count === 1 ? "" : "s"} from ${files.length} files in one document.`}
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "merged.pdf"}`}
        resetLabel="Merge more files"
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
        prompt="Drag and drop your PDFs here"
        disabled={busy}
      />

      {count > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Pages of the merged document">
          <h2 className="text-sm font-semibold">Your merged document · {count} page{count === 1 ? "" : "s"}</h2>
          <p className="mt-1 text-xs text-muted">
            Drag pages to reorder them, or use the arrows. Remove or rotate single pages. This is the order they will be
            merged in.
          </p>

          <ul className="mt-4 grid max-h-[34rem] grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3 overflow-y-auto p-1">
            {sequence.pages.map((page, index) => {
              const doc = docs.get(page.docId);
              const label = `${names.get(page.docId) ?? "File"} · p${page.page}`;
              return (
                <li
                  key={page.key}
                  draggable={!busy}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", page.key);
                    setDraggingKey(page.key);
                  }}
                  onDragOver={(e) => {
                    if (draggingKey) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(page.key);
                  }}
                  onDragEnd={() => setDraggingKey(null)}
                  className={cn("rounded-lg", !busy && "cursor-grab", draggingKey === page.key && "opacity-40")}
                >
                  {doc ? (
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

                  <div className="mt-1 flex items-center justify-center gap-0.5">
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy || index === 0}
                      onClick={() => update((pages) => movePage(pages, page.key, -1))}
                      aria-label={`Move page ${index + 1} earlier`}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy || index === count - 1}
                      onClick={() => update((pages) => movePage(pages, page.key, 1))}
                      aria-label={`Move page ${index + 1} later`}
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy}
                      onClick={() => update((pages) => rotatePage(pages, page.key))}
                      aria-label={`Rotate page ${index + 1}`}
                    >
                      <RotateCw className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      disabled={busy}
                      onClick={() => update((pages) => removePage(pages, page.key))}
                      aria-label={`Remove page ${index + 1}`}
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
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
            <button
              type="button"
              onClick={merge}
              disabled={!canMerge}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Merge PDFs"}
            </button>
            <p className="text-sm text-muted">
              {files.length < 2
                ? "Add at least two PDFs to merge."
                : uploading
                  ? "Waiting for uploads to finish…"
                  : count === 0
                    ? "Every page was removed. Add a file to continue."
                    : `${count} page${count === 1 ? "" : "s"} will be merged in the order shown.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}