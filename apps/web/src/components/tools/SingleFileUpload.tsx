"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, FileText, Loader2, Upload, X } from "lucide-react";
import { useHandoff } from "@/hooks/useHandoff";
import { uploadFile, type UploadedFile } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";
import { setWorkFile } from "@/lib/workfile";

interface Props {
  onChange: (file: UploadedFile | null) => void;
  onFileSelected?: (file: File | null) => void;
  disabled?: boolean;
  accept?: string;
  prompt?: string;
  endpoint?: string;
}

interface State {
  name: string;
  size: number;
  status: "uploading" | "ready" | "error";
  progress: number;
  pages?: number | null;
  error?: string;
}

export function SingleFileUpload({
  onChange,
  onFileSelected,
  disabled,
  accept = ".pdf,application/pdf",
  prompt = "Drag and drop your PDF here",
  endpoint,
}: Props) {
  const [state, setState] = useState<State | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => controller.current?.abort();
  }, []);

  function pick(file: File) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    onChange(null);
    onFileSelected?.(file);
    // The file can be carried to another tool through the Switch tool menu. Files from a special upload route can't.
    setWorkFile(endpoint ? null : file);
    setState({ name: file.name, size: file.size, status: "uploading", progress: 0 });

    uploadFile(file, (p) => setState((s) => (s ? { ...s, progress: p } : s)), current.signal, endpoint)
      .then((uploaded) => {
        setState({ name: uploaded.name, size: uploaded.size, status: "ready", progress: 1, pages: uploaded.pages });
        onChange(uploaded);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setState((s) =>
          s ? { ...s, status: "error", error: err instanceof Error ? err.message : "Upload failed." } : s,
        );
      });
  }

  // A file chosen on the homepage, or carried from another tool, arrives here already selected.
  useHandoff((files) => {
    if (files[0]) pick(files[0]);
  });

  function clear() {
    controller.current?.abort();
    setState(null);
    onChange(null);
    onFileSelected?.(null);
    setWorkFile(null);
  }

  if (state) {
    return (
      <div
        className={cn(
          "flex items-center gap-3 rounded-xl border bg-surface px-4 py-3",
          state.status === "error" ? "border-red-500/40" : "border-border",
        )}
      >
        {state.status === "error" ? (
          <AlertCircle className="h-5 w-5 shrink-0 text-red-500" aria-hidden />
        ) : state.status === "uploading" ? (
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent-text motion-reduce:animate-none" aria-hidden />
        ) : (
          <FileText className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{state.name}</p>
          {state.status === "uploading" && (
            <div className="mt-1.5 flex items-center gap-2">
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
                role="progressbar"
                aria-label={`Uploading ${state.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(state.progress * 100)}
              >
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${state.progress * 100}%` }} />
              </div>
              <span className="w-9 text-right text-xs text-muted">{Math.round(state.progress * 100)}%</span>
            </div>
          )}
          {state.status === "ready" && (
            <p className="text-xs text-muted">
              {formatBytes(state.size)}
              {state.pages ? ` · ${state.pages} page${state.pages === 1 ? "" : "s"}` : ""}
            </p>
          )}
          {state.status === "error" && <p className="text-xs text-red-600 dark:text-red-400">{state.error}</p>}
        </div>
        <button
          type="button"
          onClick={clear}
          disabled={disabled}
          aria-label={`Remove ${state.name}`}
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${prompt}, or press Enter to browse`}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) pick(file);
      }}
      className={cn(
        "cursor-pointer rounded-3xl border-2 border-dashed bg-surface p-8 text-center shadow-card transition-all duration-200 sm:p-10",
        dragging ? "border-accent bg-accent-soft shadow-pop" : "border-border hover:border-accent/60 hover:shadow-pop",
      )}
    >
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
        <Upload className="h-6 w-6" aria-hidden />
      </span>
      <p className="mt-4 font-semibold">{prompt}</p>
      <p className="mt-1 text-sm text-muted">
        or <span className="font-medium text-accent-text underline underline-offset-4">browse your computer</span> · up to 25 MB
      </p>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) pick(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}