"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { useJob } from "@/hooks/useJob";
import { API_URL, startCompress, type CompressLevel, type UploadedFile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";

const LEVELS: { value: CompressLevel; title: string; text: string }[] = [
  { value: "low", title: "Light", text: "Best quality, smaller saving." },
  { value: "recommended", title: "Balanced", text: "Good quality, good saving." },
  { value: "strong", title: "Maximum", text: "Smallest file, photos lose some detail." },
];

export function CompressTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [level, setLevel] = useState<CompressLevel>("recommended");
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";

  function compress() {
    if (!file) return;
    void run(() => startCompress(file.id, level), {
      queued: "Waiting in the queue…",
      running: "Compressing your PDF…",
    });
  }

  function startOver() {
    reset();
    setFile(null);
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done" && file) {
    const { job } = phase;
    const after = job.result_size;
    const saved = after !== null ? Math.max(0, Math.round((1 - after / file.size) * 100)) : null;
    const message =
      after !== null
        ? `${formatBytes(file.size)} → ${formatBytes(after)}${saved !== null ? ` (${saved}% smaller)` : ""}`
        : "Your PDF has been compressed.";
    return (
      <ResultCard
        title="Your PDF is smaller"
        message={message}
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "compressed.pdf"}`}
        resetLabel="Compress another PDF"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload key={uploaderKey} onChange={setFile} disabled={busy} />

      {file && (
        <fieldset disabled={busy} className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Compression level</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {LEVELS.map((l) => (
              <label
                key={l.value}
                className={cn(
                  "cursor-pointer rounded-xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ring)]",
                  level === l.value ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="compress-level"
                  value={l.value}
                  checked={level === l.value}
                  onChange={() => setLevel(l.value)}
                  className="sr-only"
                />
                <span className="block text-sm font-medium">{l.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{l.text}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted">
            Works best on PDFs with photos or scans. Text-only PDFs are already small and may not shrink.
          </p>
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
              onClick={compress}
              disabled={!file}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Compress PDF"}
            </button>
            {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}