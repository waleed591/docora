"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { OptionCards } from "@/components/tools/OptionCards";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { useJob } from "@/hooks/useJob";
import { API_URL, startPdfToImages, type UploadedFile } from "@/lib/api";

type Dpi = 72 | 150 | 300;

const RESOLUTIONS = [
  { value: 72 as Dpi, title: "Screen", text: "Smallest files, fine for viewing." },
  { value: 150 as Dpi, title: "Standard", text: "Good for most uses." },
  { value: 300 as Dpi, title: "High quality", text: "For printing. Larger files." },
];

export function PdfToImageTool({ format }: { format: "jpg" | "png" }) {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [dpi, setDpi] = useState<Dpi>(150);
  const [pages, setPages] = useState("");
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const label = format.toUpperCase();

  function convert() {
    if (!file) return;
    void run(() => startPdfToImages(file.id, format, dpi, pages), {
      queued: "Waiting in the queue…",
      running: `Creating ${label} images…`,
    });
  }

  function startOver() {
    reset();
    setFile(null);
    setPages("");
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done") {
    const { job } = phase;
    const zipped = job.result_name?.endsWith(".zip");
    return (
      <ResultCard
        title={`Your ${label} ${zipped ? "images are" : "image is"} ready`}
        message={zipped ? "Several pages are bundled into a ZIP file." : "Your page has been converted."}
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "result"}`}
        resetLabel="Convert another PDF"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload key={uploaderKey} onChange={setFile} disabled={busy} />

      {file && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>
          <OptionCards name="resolution" value={dpi} options={RESOLUTIONS} onChange={setDpi} columns={3} />
          <div>
            <label htmlFor="pages" className="block text-sm font-medium">
              Pages (optional)
            </label>
            <input
              id="pages"
              type="text"
              value={pages}
              onChange={(e) => setPages(e.target.value)}
              placeholder="All pages"
              autoComplete="off"
              className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-4 text-sm placeholder:text-muted/70"
            />
            <p className="mt-2 text-xs text-muted">
              This document has {file.pages} page{file.pages === 1 ? "" : "s"}. Leave blank for all, or enter
              something like 1-3, 5. Up to 100 pages per run.
            </p>
          </div>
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
              onClick={convert}
              disabled={!file}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : `Convert to ${label}`}
            </button>
            {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}