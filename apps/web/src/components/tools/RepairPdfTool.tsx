"use client";

import { useRef, useState } from "react";
import { AlertCircle, FileUp, Loader2 } from "lucide-react";
import { ResultCard } from "@/components/tools/ResultCard";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startRepair, uploadDamagedPdf } from "@/lib/repair-api";

export function RepairPdfTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { phase, run, reset } = useJob();
  const busy = phase.kind === "processing" || uploading;

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    setUploading(true);
    setUploadError(null);
    setFile(null);
    reset();
    try {
      setFile(await uploadDamagedPdf(picked));
    } catch (caught) {
      setUploadError(caught instanceof Error ? caught.message : "The file couldn't be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  function go() {
    if (!file) return;
    void run(() => startRepair(file.id), { queued: "Waiting in the queue…", running: "Repairing your PDF…" });
  }

  function startOver() {
    reset();
    setFile(null);
    setUploadError(null);
  }

  if (phase.kind === "done") {
    const pictures = (phase.job.result_name ?? "").includes("-repaired-pictures");
    return (
      <ResultCard
        title="Your PDF was repaired"
        message={
          pictures
            ? "The file couldn't be read normally, so each readable page was redrawn as a picture. The pages look right, but their text is no longer selectable. Run OCR PDF on the result to get searchable text back. Pages that couldn't be read are missing."
            : "Every page that could be read was copied into a clean file, with its text. Pages that couldn't be read are missing, so check the page count and the content."
        }
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "repaired.pdf"}`}
        resetLabel="Repair another PDF"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
        <FileUp className="mx-auto h-8 w-8 text-muted" aria-hidden />
        <p className="mt-3 text-sm font-medium">{file ? file.name : "Choose the damaged PDF"}</p>
        <input ref={inputRef} type="file" accept=".pdf,application/pdf" hidden onChange={(event) => void pick(event)} />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-3" })}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {file ? "Choose a different file" : "Choose a PDF"}
        </button>
      </div>

      <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
        <li>First, the file is rebuilt by copying every page that can still be read, keeping its text. Pages that can&apos;t be read are left out.</li>
        <li>If that finds nothing, each page is redrawn as a picture instead. The pages look right, but their text isn&apos;t selectable. The result&apos;s file name says so.</li>
        <li>Bookmarks and form fields aren&apos;t kept. Content that is gone from the file can&apos;t be recovered, and a file that isn&apos;t really a PDF fails.</li>
        <li>Password-protected files need Unlock PDF first. Up to the normal page limit.</li>
      </ul>

      <div aria-live="polite">
        {(uploadError || phase.kind === "failed") && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
            <p>{uploadError ?? (phase.kind === "failed" ? phase.message : "")}</p>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-3">
        {phase.kind === "processing" ? (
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
          <button type="button" onClick={go} disabled={!file || busy} className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}>
            {phase.kind === "failed" ? "Try again" : "Repair PDF"}
          </button>
        )}
        {!file && !uploading && <p className="text-sm text-muted">Choose a PDF to get started.</p>}
      </div>
    </div>
  );
}