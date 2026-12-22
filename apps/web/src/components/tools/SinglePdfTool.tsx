"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { PdfSourcePreview } from "@/components/pdf/PdfSourcePreview";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { UseResultMenu } from "@/components/tools/UseResultMenu";
import { useJob } from "@/hooks/useJob";
import { API_URL, type JobInfo, type UploadedFile } from "@/lib/api";
import { cn } from "@/lib/cn";

interface Props {
  start: (file: UploadedFile) => Promise<JobInfo>;
  runLabel: string;
  busyLabel: string;
  doneTitle: string;
  doneMessage: (file: UploadedFile, job: JobInfo) => string;
  resetLabel: string;
  canRun?: boolean;
  /** localFile is the browser's own copy of the chosen file, for previews. busy is true while a job runs. */
  options?: (file: UploadedFile, localFile: File | null, busy: boolean) => React.ReactNode;
  optionsTitle?: string;
  onFileChange?: (file: UploadedFile | null) => void;
  onReset?: () => void;
  uploadEndpoint?: string;
  uploadPrompt?: string;
  accept?: string;
  emptyHint?: string;
  /** Show a preview of the real result (PDF pages or images). On by default. */
  previewResult?: boolean;
  /** Extra content on the result screen, such as a size comparison. */
  resultExtra?: (file: UploadedFile, job: JobInfo) => React.ReactNode;
  /** Show a strip of thumbnails of the chosen PDF before the options. On by default. Tools with their own page view turn it off. */
  sourcePreview?: boolean;
}

export function SinglePdfTool({
  start,
  runLabel,
  busyLabel,
  doneTitle,
  doneMessage,
  resetLabel,
  canRun = true,
  options,
  optionsTitle = "Options",
  onFileChange,
  onReset,
  uploadEndpoint,
  uploadPrompt,
  accept,
  emptyHint = "Add a PDF to get started.",
  previewResult = true,
  resultExtra,
  sourcePreview = true,
}: Props) {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const localIsPdf = localFile !== null && /\.pdf$/i.test(localFile.name);

  function handleFile(next: UploadedFile | null) {
    setFile(next);
    onFileChange?.(next);
  }

  function go() {
    if (!file) return;
    void run(() => start(file), { queued: "Waiting in the queue…", running: busyLabel });
  }

  function startOver() {
    reset();
    handleFile(null);
    setLocalFile(null);
    onReset?.();
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done" && file) {
    return (
      <ResultCard
        title={doneTitle}
        message={doneMessage(file, phase.job)}
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "result.pdf"}`}
        resetLabel={resetLabel}
        onReset={startOver}
        preview={previewResult}
      >
        <UseResultMenu jobId={phase.job.id} name={phase.job.result_name ?? ""} /> then         {resultExtra?.(file, phase.job)}
      </ResultCard>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        key={uploaderKey}
        onChange={handleFile}
        onFileSelected={setLocalFile}
        disabled={busy}
        endpoint={uploadEndpoint}
        prompt={uploadPrompt}
        accept={accept}
      />

      {file && sourcePreview && localIsPdf && localFile && <PdfSourcePreview file={localFile} />}

      {file && options && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">{optionsTitle}</legend>
          {options(file, localFile, busy)}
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

      {/* Once a file is chosen, the action stays in view however long the options are. */}
      <div
        className={cn(
          "flex flex-col items-center gap-3",
          file && "sticky bottom-3 z-10 rounded-2xl border border-border bg-background/90 px-4 py-3 shadow-pop backdrop-blur",
        )}
      >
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
              disabled={!file || !canRun}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : runLabel}
            </button>
            {!file && <p className="text-sm text-muted">{emptyHint}</p>}
          </>
        )}
      </div>
    </div>
  );
}