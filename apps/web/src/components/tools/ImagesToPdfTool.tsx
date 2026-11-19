"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { OptionCards } from "@/components/tools/OptionCards";
import { ResultCard } from "@/components/tools/ResultCard";
import { useJob } from "@/hooks/useJob";
import { API_URL, startImagesToPdf } from "@/lib/api";

type PageSize = "image" | "a4";

const PAGE_SIZES = [
  { value: "image" as PageSize, title: "Match each image", text: "Each page is the size of its image." },
  { value: "a4" as PageSize, title: "A4 pages", text: "Images are centred on white A4 pages." },
];

export function ImagesToPdfTool({ accept, prompt }: { accept: string; prompt: string }) {
  const [list, setList] = useState<ReadyState>({ files: [], uploading: false });
  const [pageSize, setPageSize] = useState<PageSize>("image");
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const count = list.files.length;
  const canCreate = count >= 1 && !list.uploading && !busy;

  function create() {
    void run(() => startImagesToPdf(list.files.map((f) => f.id), pageSize), {
      queued: "Waiting in the queue…",
      running: "Creating your PDF…",
    });
  }

  function startOver() {
    reset();
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done") {
    const { job } = phase;
    return (
      <ResultCard
        title="Your PDF is ready"
        message={`${count} image${count === 1 ? "" : "s"} combined into one PDF.`}
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "images.pdf"}`}
        resetLabel="Start over"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MultiFileUpload key={uploaderKey} onChange={setList} accept={accept} prompt={prompt} reorderable disabled={busy} />

      {count > 0 && (
        <fieldset disabled={busy} className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Page size</legend>
          <OptionCards name="page-size" value={pageSize} options={PAGE_SIZES} onChange={setPageSize} />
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
            <button
              type="button"
              onClick={create}
              disabled={!canCreate}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Create PDF"}
            </button>
            <p className="text-sm text-muted">
              {count === 0
                ? "Add at least one image."
                : list.uploading
                  ? "Waiting for uploads to finish…"
                  : `${count} image${count === 1 ? "" : "s"} will become pages in the order shown.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}