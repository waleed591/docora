"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Field, inputClass } from "@/components/tools/fields";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startRemoveBackground, type BackgroundMode } from "@/lib/convert-api";

export function RemoveBackgroundTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [mode, setMode] = useState<BackgroundMode>("photo");
  const [tolerance, setTolerance] = useState(15);
  const [uploaderKey, setUploaderKey] = useState(0);
  const { phase, run, reset } = useJob();
  const busy = phase.kind === "processing";

  function go() {
    if (!file) return;
    void run(() => startRemoveBackground(file.id, mode, tolerance), { queued: "Waiting in the queue…", running: "Removing the background…" });
  }

  function startOver() {
    reset();
    setFile(null);
    setUploaderKey((key) => key + 1);
  }

  if (phase.kind === "done") {
    return (
      <ResultCard
        title="Your picture is ready"
        message="The background is transparent. The preview shows transparent areas as white."
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "picture.png"}`}
        resetLabel="Another picture"
        onReset={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        key={uploaderKey}
        onChange={setFile}
        disabled={busy}
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        prompt="Drag and drop your picture here"
      />

      {file && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>
          <Field id="bg-mode" label="Method">
            <select id="bg-mode" value={mode} onChange={(e) => setMode(e.target.value as BackgroundMode)} className={inputClass}>
              <option value="photo">Photo (finds the subject with a model)</option>
              <option value="solid">Solid colour background (no model)</option>
            </select>
          </Field>
          {mode === "solid" && (
            <div>
              <label htmlFor="bg-tolerance" className="block text-sm font-medium">
                How close to the background colour: {tolerance}
              </label>
              <input
                id="bg-tolerance"
                type="range"
                min={1}
                max={100}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
                className="mt-1.5 w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-xs text-muted">Raise it if background is left behind, lower it if parts of the subject disappear.</p>
            </div>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            {mode === "photo" ? (
              <li>Works best on pictures with one clear subject. Fine detail such as hair can be rough. It needs the model installed on the server, and says so if it isn&apos;t.</li>
            ) : (
              <li>Removes the plain colour around the edges of the picture. A same-coloured area the edges can&apos;t reach, like the inside of a ring, is kept. It can&apos;t handle photos with a busy background.</li>
            )}
            <li>The result is a PNG with a transparent background. Your picture is processed on this server and not sent to any outside service.</li>
          </ul>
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
            <button type="button" onClick={go} disabled={!file} className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}>
              {phase.kind === "failed" ? "Try again" : "Remove background"}
            </button>
            {!file && <p className="text-sm text-muted">Add a JPG, PNG or WebP picture to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}