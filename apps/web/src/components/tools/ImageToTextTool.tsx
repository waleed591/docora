"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Download, Loader2, RotateCcw } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { LanguageSelect } from "@/components/tools/LanguageSelect";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { useJob } from "@/hooks/useJob";
import { API_URL, type UploadedFile } from "@/lib/api";
import { startImageToText } from "@/lib/ocr-api";

export function ImageToTextTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [language, setLanguage] = useState("eng");
  const [uploaderKey, setUploaderKey] = useState(0);
  const [loaded, setLoaded] = useState<{ url: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const { phase, run, reset } = useJob();

  const busy = phase.kind === "processing";
  const downloadUrl = phase.kind === "done" ? `${API_URL}${phase.job.download_url}` : null;

  useEffect(
    () => () => {
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!downloadUrl) return;
    let cancelled = false;
    fetch(downloadUrl)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error("download failed"))))
      .then((text) => {
        if (!cancelled) setLoaded({ url: downloadUrl, text });
      })
      .catch(() => {
        /* the Download button still works if the preview can't load */
      });
    return () => {
      cancelled = true;
    };
  }, [downloadUrl]);

  const text = loaded && loaded.url === downloadUrl ? loaded.text : null;

  function handleSelected(selected: File | null) {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    imageUrlRef.current = selected ? URL.createObjectURL(selected) : null;
    setImageUrl(imageUrlRef.current);
  }

  function go() {
    if (!file) return;
    void run(() => startImageToText(file.id, language), {
      queued: "Waiting in the queue…",
      running: "Recognising text…",
    });
  }

  function startOver() {
    reset();
    setFile(null);
    handleSelected(null);
    setCopied(false);
    setUploaderKey((k) => k + 1);
  }

  function copy() {
    if (!text) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (phase.kind === "done" && downloadUrl) {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-500/10 text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden />
            </span>
            <h2 className="text-xl font-semibold tracking-tight">Your text is ready</h2>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-sm font-medium">Your image</p>
              {imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="The image you uploaded"
                  className="mt-2 max-h-96 w-full rounded-xl border border-border bg-white object-contain"
                />
              )}
            </div>
            <div>
              <label htmlFor="recognised-text" className="block text-sm font-medium">
                Recognised text
              </label>
              <textarea
                id="recognised-text"
                readOnly
                value={text ?? "Loading the text…"}
                rows={12}
                className="mt-2 w-full rounded-xl border border-border bg-background p-4 font-mono text-sm"
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">Check the result for mistakes, especially numbers and names.</p>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={copy} disabled={!text} className={buttonStyles({ variant: "secondary", size: "lg" })}>
              <Copy className="h-4 w-4" aria-hidden />
              {copied ? "Copied" : "Copy text"}
            </button>
            <a href={downloadUrl} className={buttonStyles({ size: "lg" })}>
              <Download className="h-5 w-5" aria-hidden />
              Download {phase.job.result_name ?? "text.txt"}
            </a>
            <button type="button" onClick={startOver} className={buttonStyles({ variant: "ghost", size: "lg" })}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              Another image
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        key={uploaderKey}
        onChange={setFile}
        onFileSelected={handleSelected}
        disabled={busy}
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        prompt="Drag and drop your image here"
      />

      {file && (
        <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>
          <LanguageSelect id="image-language" value={language} onChange={setLanguage} />
          <p className="text-xs text-muted">
            Works best on clear, well-lit, straight-on photos or screenshots of printed text. Handwriting is not
            supported.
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
              onClick={go}
              disabled={!file}
              className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
            >
              {phase.kind === "failed" ? "Try again" : "Extract text"}
            </button>
            {!file && <p className="text-sm text-muted">Add a JPG, PNG or WebP image to get started.</p>}
          </>
        )}
      </div>
    </div>
  );
}