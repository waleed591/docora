"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Download, FileText, Loader2, Plus, RotateCcw, X,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { API_URL, getJob, startMerge, uploadFile, type JobInfo } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

type ItemStatus = "uploading" | "ready" | "error";

interface Item {
  key: number;
  name: string;
  size: number;
  status: ItemStatus;
  progress: number;
  serverId?: string;
  pages?: number | null;
  error?: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "processing"; label: string }
  | { kind: "done"; job: JobInfo }
  | { kind: "failed"; message: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function MergeTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const controllers = useRef(new Map<number, AbortController>());
  const cancelled = useRef(false);

  useEffect(() => {
    const map = controllers.current;
    return () => {
      cancelled.current = true;
      map.forEach((c) => c.abort());
    };
  }, []);

  function patch(key: number, changes: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...changes } : i)));
  }

  function addFiles(list: FileList | File[]) {
    for (const file of Array.from(list)) {
      const key = nextKey.current++;
      const controller = new AbortController();
      controllers.current.set(key, controller);
      setItems((prev) => [
        ...prev,
        { key, name: file.name, size: file.size, status: "uploading", progress: 0 },
      ]);
      uploadFile(file, (p) => patch(key, { progress: p }), controller.signal)
        .then((uploaded) =>
          patch(key, { status: "ready", progress: 1, serverId: uploaded.id, pages: uploaded.pages, name: uploaded.name }),
        )
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          patch(key, { status: "error", error: err instanceof Error ? err.message : "Upload failed." });
        })
        .finally(() => controllers.current.delete(key));
    }
  }

  function remove(key: number) {
    controllers.current.get(key)?.abort();
    setItems((prev) => prev.filter((i) => i.key !== key));
  }

  function move(key: number, direction: -1 | 1) {
    setItems((prev) => {
      const index = prev.findIndex((i) => i.key === key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const ready = items.filter((i) => i.status === "ready" && i.serverId);
  const uploading = items.some((i) => i.status === "uploading");
  const busy = phase.kind === "processing";
  const canMerge = ready.length >= 2 && !uploading && !busy;

  async function merge() {
    cancelled.current = false;
    setPhase({ kind: "processing", label: "Starting…" });
    try {
      let job = await startMerge(ready.map((i) => i.serverId as string));
      while (job.status === "queued" || job.status === "running") {
        setPhase({
          kind: "processing",
          label: job.status === "queued" ? "Waiting in the queue…" : "Merging your files…",
        });
        await sleep(600);
        if (cancelled.current) return;
        job = await getJob(job.id);
      }
      if (cancelled.current) return;
      if (job.status === "succeeded") setPhase({ kind: "done", job });
      else setPhase({ kind: "failed", message: job.error_message ?? "Merging failed." });
    } catch (err) {
      setPhase({ kind: "failed", message: err instanceof Error ? err.message : "Merging failed." });
    }
  }

  function stopWaiting() {
    cancelled.current = true;
    setPhase({ kind: "idle" });
  }

  function startOver() {
    controllers.current.forEach((c) => c.abort());
    setItems([]);
    setPhase({ kind: "idle" });
  }

  if (phase.kind === "done") {
    const { job } = phase;
    return (
      <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-card sm:p-12">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-green-500/10 text-green-600 dark:text-green-400">
          <CheckCircle2 className="h-7 w-7" aria-hidden />
        </span>
        <h2 className="mt-5 text-2xl font-semibold tracking-tight">Your PDF is ready</h2>
        <p className="mt-2 text-muted">{ready.length} files merged into one document.</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a href={`${API_URL}${job.download_url}`} className={buttonStyles({ size: "lg" })}>
            <Download className="h-5 w-5" aria-hidden />
            Download {job.result_name ?? "merged.pdf"}
          </a>
          <button type="button" onClick={startOver} className={buttonStyles({ variant: "secondary", size: "lg" })}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            Merge more files
          </button>
        </div>
        <p className="mt-6 text-xs text-muted">Files are deleted automatically after a short time.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div
        role="button"
        tabIndex={0}
        aria-label="Add PDF files: drag them here or press Enter to browse"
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
          if (!busy && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "cursor-pointer rounded-3xl border-2 border-dashed bg-surface p-8 text-center shadow-card transition-all duration-200",
          dragging ? "border-accent bg-accent-soft shadow-pop" : "border-border hover:border-accent/60 hover:shadow-pop",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
          <Plus className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-4 font-semibold">{items.length ? "Add more PDFs" : "Drag and drop your PDFs here"}</p>
        <p className="mt-1 text-sm text-muted">
          or <span className="font-medium text-accent-text underline underline-offset-4">browse your computer</span> · up to 25 MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept=".pdf,application/pdf"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="space-y-2" aria-label="Files to merge, in merge order">
          {items.map((item, index) => (
            <li
              key={item.key}
              className={cn(
                "flex items-center gap-3 rounded-xl border bg-surface px-4 py-3",
                item.status === "error" ? "border-red-500/40" : "border-border",
              )}
            >
              {item.status === "error" ? (
                <AlertCircle className="h-5 w-5 shrink-0 text-red-500" aria-hidden />
              ) : item.status === "uploading" ? (
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent-text motion-reduce:animate-none" aria-hidden />
              ) : (
                <FileText className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.name}</p>
                {item.status === "uploading" && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div
                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
                      role="progressbar"
                      aria-label={`Uploading ${item.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(item.progress * 100)}
                    >
                      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${item.progress * 100}%` }} />
                    </div>
                    <span className="w-9 text-right text-xs text-muted">{Math.round(item.progress * 100)}%</span>
                  </div>
                )}
                {item.status === "ready" && (
                  <p className="text-xs text-muted">
                    {formatBytes(item.size)}
                    {item.pages ? ` · ${item.pages} page${item.pages === 1 ? "" : "s"}` : ""}
                  </p>
                )}
                {item.status === "error" && (
                  <p className="text-xs text-red-600 dark:text-red-400">{item.error}</p>
                )}
              </div>

              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => move(item.key, -1)}
                  disabled={index === 0 || busy}
                  aria-label={`Move ${item.name} up`}
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => move(item.key, 1)}
                  disabled={index === items.length - 1 || busy}
                  aria-label={`Move ${item.name} down`}
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                >
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => remove(item.key)}
                  disabled={busy}
                  aria-label={`Remove ${item.name}`}
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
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
            <button type="button" onClick={stopWaiting} className={buttonStyles({ variant: "ghost", size: "sm" })}>
              Stop waiting
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={merge} disabled={!canMerge} className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}>
              {phase.kind === "failed" ? "Try again" : "Merge PDFs"}
            </button>
            <p className="text-sm text-muted">
              {ready.length < 2
                ? "Add at least two PDFs to merge."
                : uploading
                  ? "Waiting for uploads to finish…"
                  : `${ready.length} files will be merged in the order shown.`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}