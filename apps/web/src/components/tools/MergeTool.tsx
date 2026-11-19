"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { ResultCard } from "@/components/tools/ResultCard";
import { useJob } from "@/hooks/useJob";
import { API_URL, startMerge } from "@/lib/api";

export function MergeTool() {
  const [list, setList] = useState<ReadyState>({ files: [], uploading: false });
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const count = list.files.length;
  const canMerge = count >= 2 && !list.uploading && !busy;

  function merge() {
    void run(() => startMerge(list.files.map((f) => f.id)), {
      queued: "Waiting in the queue…",
      running: "Merging your files…",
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
        message={`${count} files merged into one document.`}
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
        onChange={setList}
        accept=".pdf,application/pdf"
        prompt="Drag and drop your PDFs here"
        reorderable
        disabled={busy}
      />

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
              {count < 2
                ? "Add at least two PDFs to merge."
                : list.uploading
                  ? "Waiting for uploads to finish…"
                  : `${count} files will be merged in the order shown.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}