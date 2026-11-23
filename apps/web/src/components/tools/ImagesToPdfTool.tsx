"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, RotateCw, X } from "lucide-react";
import { LivePreview } from "@/components/pdf/LivePreview";
import { Field, inputClass } from "@/components/tools/fields";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { OptionCards } from "@/components/tools/OptionCards";
import { ResultCard } from "@/components/tools/ResultCard";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { API_URL } from "@/lib/api";
import {
  startImagesToPdfLayout,
  type PdfMargin,
  type PdfOrientation,
  type PdfPageSize,
} from "@/lib/assemble-api";
import { cn } from "@/lib/cn";
import { fetchPreviewImage } from "@/lib/preview-api";
import {
  EMPTY_SEQUENCE,
  movePage,
  movePageTo,
  reconcileSequence,
  removePage,
  rotatePage,
  type SequenceState,
} from "@/lib/pdf/sequence";

const PAGE_SIZES = [
  { value: "image" as PdfPageSize, title: "Match each image", text: "Each page is the size of its image." },
  { value: "a4" as PdfPageSize, title: "A4", text: "Images are centred on A4 pages." },
  { value: "letter" as PdfPageSize, title: "Letter", text: "Images are centred on US Letter pages." },
];

const iconButton =
  "rounded-md p-1 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

export function ImagesToPdfTool({ accept, prompt }: { accept: string; prompt: string }) {
  const [uploading, setUploading] = useState(false);
  const [sequence, setSequence] = useState<SequenceState>(EMPTY_SEQUENCE);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [pageSize, setPageSize] = useState<PdfPageSize>("image");
  const [orientation, setOrientation] = useState<PdfOrientation>("auto");
  const [margin, setMargin] = useState<PdfMargin>("none");
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const urls = useRef(new Map<string, string>());
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const pages = sequence.pages;
  const count = pages.length;
  const previewIndex = Math.min(Math.max(pages.findIndex((page) => page.key === previewKey), 0), Math.max(count - 1, 0));

  useEffect(() => {
    const held = urls.current;
    return () => {
      held.forEach((url) => URL.revokeObjectURL(url));
      held.clear();
    };
  }, []);

  function handleUploads(state: ReadyState) {
    setUploading(state.uploading);
    const sources = state.sources ?? [];
    const created: Record<string, string> = {};
    state.files.forEach((file, index) => {
      const source = sources[index];
      if (source && !urls.current.has(file.id)) {
        const url = URL.createObjectURL(source);
        urls.current.set(file.id, url);
        created[file.id] = url;
      }
    });

    const present = new Set(state.files.map((file) => file.id));
    const gone = [...urls.current.keys()].filter((id) => !present.has(id));
    gone.forEach((id) => {
      const url = urls.current.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.current.delete(id);
    });
    if (Object.keys(created).length > 0 || gone.length > 0) {
      setThumbs((previous) => {
        const next = { ...previous, ...created };
        gone.forEach((id) => delete next[id]);
        return next;
      });
    }

    setSequence((previous) =>
      reconcileSequence(
        previous,
        state.files.map((file) => ({ id: file.id, pages: 1 })),
      ),
    );
  }

  function update(change: (list: SequenceState["pages"]) => SequenceState["pages"]) {
    setSequence((previous) => ({ ...previous, pages: change(previous.pages) }));
  }

  const ids = pages.map((page) => page.docId);
  const rotations = pages.map((page) => page.rotation);
  const canCreate = count >= 1 && !uploading && !busy;

  function create() {
    void run(() => startImagesToPdfLayout(ids, rotations, { pageSize, orientation, margin }), {
      queued: "Waiting in the queue…",
      running: "Creating your PDF…",
    });
  }

  function startOver() {
    reset();
    setSequence(EMPTY_SEQUENCE);
    setPreviewKey(null);
    setUploaderKey((key) => key + 1);
  }

  if (phase.kind === "done") {
    return (
      <ResultCard
        title="Your PDF is ready"
        message={`${count} image${count === 1 ? "" : "s"} combined into one PDF.`}
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "images.pdf"}`}
        resetLabel="Start over"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MultiFileUpload key={uploaderKey} onChange={handleUploads} accept={accept} prompt={prompt} disabled={busy} />

      {count > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Pages of the PDF">
          <h2 className="text-sm font-semibold">
            {count} page{count === 1 ? "" : "s"}
          </h2>
          <p className="mt-1 text-xs text-muted">
            Drag images to reorder them, or use the arrows. Rotate or remove single images. Click an image to preview its page below.
          </p>
          <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
            {pages.map((page, index) => (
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
                  if (draggingKey) update((list) => movePageTo(list, draggingKey, page.key));
                  setDraggingKey(null);
                }}
                onDragEnd={() => setDraggingKey(null)}
                className={cn(draggingKey === page.key && "opacity-40")}
              >
                <button
                  type="button"
                  onClick={() => setPreviewKey(page.key)}
                  aria-label={`Preview page ${index + 1}`}
                  aria-pressed={index === previewIndex}
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-lg border bg-surface-2",
                    index === previewIndex ? "border-accent ring-2 ring-accent" : "border-border",
                  )}
                >
                  {thumbs[page.docId] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbs[page.docId]}
                      alt={`Image ${index + 1}`}
                      draggable={false}
                      style={{ transform: `rotate(${page.rotation}deg)` }}
                      className="absolute inset-0 h-full w-full object-contain p-1 transition-transform"
                    />
                  )}
                </button>
                <p className="mt-1 text-center text-xs text-muted">{index + 1}</p>
                <div className="flex items-center justify-center gap-0.5">
                  <button type="button" className={iconButton} disabled={busy || index === 0} onClick={() => update((list) => movePage(list, page.key, -1))} aria-label={`Move image ${index + 1} earlier`}>
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" className={iconButton} disabled={busy || index === count - 1} onClick={() => update((list) => movePage(list, page.key, 1))} aria-label={`Move image ${index + 1} later`}>
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" className={iconButton} disabled={busy} onClick={() => update((list) => rotatePage(list, page.key))} aria-label={`Rotate image ${index + 1}`}>
                    <RotateCw className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" className={iconButton} disabled={busy} onClick={() => update((list) => removePage(list, page.key))} aria-label={`Remove image ${index + 1}`}>
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {count > 0 && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Page layout</legend>
          <OptionCards name="page-size" value={pageSize} options={PAGE_SIZES} onChange={setPageSize} columns={3} />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="orientation"
              label="Orientation"
              hint={pageSize === "image" ? "Pages match each image, so orientation follows the image." : undefined}
            >
              <select
                id="orientation"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as PdfOrientation)}
                disabled={pageSize === "image"}
                className={inputClass}
              >
                <option value="auto">Automatic (follow each image)</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </Field>
            <Field id="margin" label="Margin" hint={pageSize === "image" ? "Adds a white border around each image." : undefined}>
              <select id="margin" value={margin} onChange={(e) => setMargin(e.target.value as PdfMargin)} className={inputClass}>
                <option value="none">None</option>
                <option value="small">Small (0.25 in)</option>
                <option value="medium">Medium (0.5 in)</option>
                <option value="large">Large (1 in)</option>
              </select>
            </Field>
          </div>

          <LivePreview
            caption={`Layout of page ${previewIndex + 1}, drawn by the code that builds your PDF`}
            enabled={count > 0 && !uploading}
            pages={1}
            requestKey={JSON.stringify([ids, rotations, pageSize, orientation, margin, previewIndex])}
            load={(_page, signal) =>
              fetchPreviewImage(
                "/api/tools/images-to-pdf/preview",
                { file_ids: ids, rotations, page_size: pageSize, orientation, margin, index: previewIndex },
                signal,
              )
            }
          />
        </fieldset>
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
            <button type="button" onClick={create} disabled={!canCreate} className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}>
              {phase.kind === "failed" ? "Try again" : "Create PDF"}
            </button>
            <p className="text-sm text-muted">
              {count === 0 ? "Add at least one image." : uploading ? "Waiting for uploads to finish…" : `${count} image${count === 1 ? "" : "s"} will become pages in the order shown.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}