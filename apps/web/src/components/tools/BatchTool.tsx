"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { ResultCard } from "@/components/tools/ResultCard";
import { useJob } from "@/hooks/useJob";
import { API_URL, type JobInfo, type UploadedFile } from "@/lib/api";

interface Props {
  accept: string;
  prompt: string;
  start: (files: UploadedFile[]) => Promise<JobInfo>;
  runLabel: string;
  busyLabel: string;
  doneTitle: string;
  doneMessage: (files: UploadedFile[], job: JobInfo) => string;
  resetLabel: string;
  canRun?: boolean;
  options?: (files: UploadedFile[]) => React.ReactNode;
  optionsTitle?: string;
}

export function BatchTool({
  accept,
  prompt,
  start,
  runLabel,
  busyLabel,
  doneTitle,
  doneMessage,
  resetLabel,
  canRun = true,
  options,
  optionsTitle = "Options",
}: Props) {
  const [list, setList] = useState<ReadyState>({ files: [], uploading: false });
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const count = list.files.length;
  const ready = count >= 1 && !list.uploading && !busy && canRun;

  function go() {
    void run(() => start(list.files), { queued: "Waiting in the queue…", running: busyLabel });
  }

  function startOver() {
    reset();
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done") {
    return (
      <ResultCard
        title={doneTitle}
        message={doneMessage(list.files, phase.job)}
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "result"}`}
        resetLabel={resetLabel}
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MultiFileUpload key={uploaderKey} onChange={setList} accept={accept} prompt={prompt} disabled={busy} />

      {count > 0 && options && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">{optionsTitle}</legend>
          {options(list.files)}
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
              onClick={go}
              disabled={!ready}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : runLabel}
            </button>
            <p className="text-sm text-muted">
              {count === 0 ? "Add at least one image." : list.uploading ? "Waiting for uploads to finish…" : ""}
            </p>
          </>
        )}
      </div>
    </div>
  );
}