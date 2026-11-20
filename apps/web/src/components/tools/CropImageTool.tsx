"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { CropEditor, defaultRect, fitRatio, type Rect, type Size } from "@/components/tools/CropEditor";
import { Field, inputClass } from "@/components/tools/fields";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { useJob } from "@/hooks/useJob";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startCropImage } from "@/lib/image-api";

const RATIOS: { key: string; label: string; value: number | null }[] = [
  { key: "free", label: "Free", value: null },
  { key: "1:1", label: "Square (1:1)", value: 1 },
  { key: "4:3", label: "Landscape (4:3)", value: 4 / 3 },
  { key: "3:4", label: "Portrait (3:4)", value: 3 / 4 },
  { key: "3:2", label: "Landscape (3:2)", value: 3 / 2 },
  { key: "2:3", label: "Portrait (2:3)", value: 2 / 3 },
  { key: "16:9", label: "Widescreen (16:9)", value: 16 / 9 },
  { key: "9:16", label: "Tall (9:16)", value: 9 / 16 },
];

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function CropImageTool() {
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<Size | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [ratioKey, setRatioKey] = useState("free");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [cropped, setCropped] = useState<Rect | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const urlRef = useRef<string | null>(null);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const ratio = RATIOS.find((r) => r.key === ratioKey)?.value ?? null;

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  function handleSelected(file: File | null) {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = file ? URL.createObjectURL(file) : null;
    setPreviewUrl(urlRef.current);
    setNatural(null);
    setRect(null);
    setPreviewFailed(false);
  }

  function handleLoaded(size: Size) {
    setNatural(size);
    setRect(ratio ? fitRatio(size, ratio) : defaultRect(size));
  }

  function chooseRatio(key: string) {
    setRatioKey(key);
    const value = RATIOS.find((r) => r.key === key)?.value ?? null;
    if (natural && value) setRect(fitRatio(natural, value));
  }

  function updateField(field: keyof Rect, raw: string) {
    if (!rect || !natural) return;
    const value = Math.round(Number(raw));
    if (!Number.isFinite(value)) return;
    let { x, y, w, h } = rect;
    if (field === "x") x = clamp(value, 0, natural.w - w);
    if (field === "y") y = clamp(value, 0, natural.h - h);
    if (field === "w") {
      w = clamp(value, 1, natural.w - x);
      if (ratio) h = clamp(Math.round(w / ratio), 1, natural.h - y);
    }
    if (field === "h") {
      h = clamp(value, 1, natural.h - y);
      if (ratio) w = clamp(Math.round(h * ratio), 1, natural.w - x);
    }
    setRect({ x, y, w, h });
  }

  function crop() {
    if (!uploaded || !rect) return;
    setCropped(rect);
    void run(() => startCropImage(uploaded.id, { x: rect.x, y: rect.y, width: rect.w, height: rect.h }), {
      queued: "Waiting in the queue…",
      running: "Cropping your image…",
    });
  }

  function startOver() {
    reset();
    handleSelected(null);
    setUploaded(null);
    setCropped(null);
    setRatioKey("free");
    setUploaderKey((k) => k + 1);
  }

  if (phase.kind === "done") {
    return (
      <ResultCard
        title="Your image is cropped"
        message={cropped ? `Cropped to ${cropped.w} × ${cropped.h} pixels.` : "Your image has been cropped."}
        downloadHref={`${API_URL}${phase.job.download_url}`}
        downloadLabel={`Download ${phase.job.result_name ?? "cropped image"}`}
        resetLabel="Crop another image"
        onReset={startOver}
      />
    );
  }

  const canCrop = !!uploaded && !!rect && !!natural && !busy;

  return (
    <div className="space-y-5">
      <SingleFileUpload
        key={uploaderKey}
        onChange={setUploaded}
        onFileSelected={handleSelected}
        disabled={busy}
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        prompt="Drag and drop your image here"
      />

      {previewUrl && !previewFailed && (
        <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <CropEditor
            src={previewUrl}
            natural={natural}
            rect={rect}
            ratio={ratio}
            disabled={busy}
            onLoad={handleLoaded}
            onError={() => setPreviewFailed(true)}
            onChange={setRect}
          />

          {natural && rect ? (
            <fieldset disabled={busy} className="space-y-4">
              <legend className="text-sm font-semibold">Crop area</legend>
              <p className="text-xs text-muted">
                Drag inside the box to move it and drag a corner to resize it. Drag on the picture to start a new area.
                The image is {natural.w} × {natural.h} pixels.
              </p>

              <Field id="crop-ratio" label="Shape">
                <select
                  id="crop-ratio"
                  value={ratioKey}
                  onChange={(e) => chooseRatio(e.target.value)}
                  className={inputClass}
                >
                  {RATIOS.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {(
                  [
                    ["x", "Left (px)"],
                    ["y", "Top (px)"],
                    ["w", "Width (px)"],
                    ["h", "Height (px)"],
                  ] as const
                ).map(([field, label]) => (
                  <Field key={field} id={`crop-${field}`} label={label}>
                    <input
                      id={`crop-${field}`}
                      type="number"
                      min={0}
                      value={rect[field]}
                      onChange={(e) => updateField(field, e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-sm text-muted">Loading the preview…</p>
          )}
        </div>
      )}

      {previewFailed && (
        <p className="text-sm text-muted">
          Your browser couldn&apos;t show a preview of this image, so it can&apos;t be cropped here. Try converting it to JPG
          or PNG first.
        </p>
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
              onClick={crop}
              disabled={!canCrop}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Crop image"}
            </button>
            {!uploaded && <p className="text-sm text-muted">Add a JPG, PNG or WebP image to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}