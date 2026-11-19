"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { useJob } from "@/hooks/useJob";
import { API_URL, startSplit, type UploadedFile } from "@/lib/api";
import { cn } from "@/lib/cn";

type Mode = "ranges" | "each";

export function SplitTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [mode, setMode] = useState<Mode>("ranges");
  const [ranges, setRanges] = useState("");
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const canSplit = !!file && !busy && (mode === "each" || ranges.trim().length > 0);

  function split() {
    if (!file) return;
    void run(() => startSplit(file.id, mode, ranges), {
      queued: "Waiting in the queue…",
      running: "Splitting your PDF…",
    });
  }

  function startOver() {
    reset();
    setFile(null);
    setRanges("");
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done") {
    const { job } = phase;
    return (
      <ResultCard
        title="Your files are ready"
        message="Your PDF has been split. Several parts are bundled into a ZIP file."
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "result"}`}
        resetLabel="Split another PDF"
        onReset={startOver}
      />
    );
  }

  const options: { value: Mode; title: string; text: string }[] = [
    { value: "ranges", title: "By page ranges", text: "Each range becomes its own PDF." },
    { value: "each", title: "Every page", text: "One PDF per page." },
  ];

  return (
    <div className="space-y-5">
      <SingleFileUpload key={uploaderKey} onChange={setFile} disabled={busy} />

      {file && (
        <fieldset disabled={busy} className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">How to split</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((o) => (
              <label
                key={o.value}
                className={cn(
                  "cursor-pointer rounded-xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ring)]",
                  mode === o.value ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="split-mode"
                  value={o.value}
                  checked={mode === o.value}
                  onChange={() => setMode(o.value)}
                  className="sr-only"
                />
                <span className="block text-sm font-medium">{o.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{o.text}</span>
              </label>
            ))}
          </div>

          {mode === "ranges" && (
            <div className="pt-1">
              <label htmlFor="ranges" className="block text-sm font-medium">
                Pages to extract
              </label>
              <input
                id="ranges"
                type="text"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
                placeholder="1-3, 5, 8-10"
                autoComplete="off"
                className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-4 text-sm placeholder:text-muted/70"
              />
              <p className="mt-2 text-xs text-muted">
                This document has {file.pages} page{file.pages === 1 ? "" : "s"}. Separate ranges with commas.
              </p>
            </div>
          )}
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
              onClick={split}
              disabled={!canSplit}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Split PDF"}
            </button>
            {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}