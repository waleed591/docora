"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { MultiFileUpload, type ReadyState } from "@/components/tools/MultiFileUpload";
import { OptionCards } from "@/components/tools/OptionCards";
import { ResultCard } from "@/components/tools/ResultCard";
import { useJob } from "@/hooks/useJob";
import { API_URL, startConvertImages, type ImageTarget } from "@/lib/api";

const LABELS: Record<ImageTarget, string> = { jpeg: "JPG", png: "PNG", webp: "WebP" };
const TEXT: Record<ImageTarget, string> = {
  jpeg: "Small files, no transparency.",
  png: "Lossless, keeps transparency.",
  webp: "Modern and compact.",
};

interface Props {
  targets: ImageTarget[];
  accept: string;
  prompt: string;
}

export function ConvertImageTool({ targets, accept, prompt }: Props) {
  const [list, setList] = useState<ReadyState>({ files: [], uploading: false });
  const [target, setTarget] = useState<ImageTarget>(targets[0]);
  const [quality, setQuality] = useState(85);
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const count = list.files.length;
  const canConvert = count >= 1 && !list.uploading && !busy;
  const lossy = target === "jpeg" || target === "webp";

  function convert() {
    void run(() => startConvertImages(list.files.map((f) => f.id), target, quality), {
      queued: "Waiting in the queue…",
      running: "Converting your images…",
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
        title="Your images are ready"
        message={`Converted ${count} image${count === 1 ? "" : "s"} to ${LABELS[target]}.${count > 1 ? " They are bundled into a ZIP file." : ""}`}
        downloadHref={`${API_URL}${job.download_url}`}
        downloadLabel={`Download ${job.result_name ?? "result"}`}
        resetLabel="Convert more images"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MultiFileUpload key={uploaderKey} onChange={setList} accept={accept} prompt={prompt} disabled={busy} />

      {count > 0 && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>

          {targets.length > 1 && (
            <OptionCards
              name="target"
              value={target}
              options={targets.map((t) => ({ value: t, title: `Convert to ${LABELS[t]}`, text: TEXT[t] }))}
              onChange={setTarget}
              columns={targets.length === 3 ? 3 : 2}
            />
          )}

          {lossy ? (
            <div>
              <label htmlFor="quality" className="block text-sm font-medium">
                Quality: {quality}
              </label>
              <input
                id="quality"
                type="range"
                min={60}
                max={100}
                step={5}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-xs text-muted">Higher quality means larger files.</p>
            </div>
          ) : (
            <p className="text-sm text-muted">PNG is lossless, so there is no quality setting.</p>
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
              onClick={convert}
              disabled={!canConvert}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : `Convert to ${LABELS[target]}`}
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