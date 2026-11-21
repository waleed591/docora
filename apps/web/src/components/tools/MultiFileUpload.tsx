"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, FileText, Loader2, Plus, X } from "lucide-react";
import { useHandoff } from "@/hooks/useHandoff";
import { uploadFile, type UploadedFile } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

export interface ReadyState {
  files: UploadedFile[];
  /** The browser's own copy of each file, in the same order as files. Used for previews. */
  sources?: File[];
  uploading: boolean;
}

interface Item {
  key: number;
  name: string;
  size: number;
  status: "uploading" | "ready" | "error";
  progress: number;
  local: File;
  uploaded?: UploadedFile;
  error?: string;
}

interface Props {
  onChange: (state: ReadyState) => void;
  accept: string;
  prompt: string;
  reorderable?: boolean;
  disabled?: boolean;
  maxFiles?: number;
}

export function MultiFileUpload({ onChange, accept, prompt, reorderable = false, disabled = false, maxFiles = 20 }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const controllers = useRef(new Map<number, AbortController>());
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const ready = items.filter((i) => i.status === "ready" && i.uploaded);
    onChangeRef.current({
      files: ready.map((i) => i.uploaded as UploadedFile),
      sources: ready.map((i) => i.local),
      uploading: items.some((i) => i.status === "uploading"),
    });
  }, [items]);

  useEffect(() => {
    const map = controllers.current;
    return () => map.forEach((c) => c.abort());
  }, []);

  function patch(key: number, changes: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...changes } : i)));
  }

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const room = Math.max(0, maxFiles - items.length);
    setNotice(incoming.length > room ? `Only ${maxFiles} files are allowed at a time.` : null);

    for (const file of incoming.slice(0, room)) {
      const key = nextKey.current++;
      const controller = new AbortController();
      controllers.current.set(key, controller);
      setItems((prev) => [
        ...prev,
        { key, name: file.name, size: file.size, status: "uploading", progress: 0, local: file },
      ]);

      uploadFile(file, (p) => patch(key, { progress: p }), controller.signal)
        .then((uploaded) => patch(key, { status: "ready", progress: 1, uploaded, name: uploaded.name }))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          patch(key, { status: "error", error: err instanceof Error ? err.message : "Upload failed." });
        })
        .finally(() => controllers.current.delete(key));
    }
  }

  // Files chosen on the homepage arrive here already selected.
  useHandoff((files) => addFiles(files));

  function remove(key: number) {
    controllers.current.get(key)?.abort();
    setItems((prev) => prev.filter((i) => i.key !== key));
    setNotice(null);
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

  return (
    <div className="space-y-4">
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
          if (!disabled && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "cursor-pointer rounded-3xl border-2 border-dashed bg-surface p-8 text-center shadow-card transition-all duration-200",
          dragging ? "border-accent bg-accent-soft shadow-pop" : "border-border hover:border-accent/60 hover:shadow-pop",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
          <Plus className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-4 font-semibold">{items.length ? "Add more files" : prompt}</p>
        <p className="mt-1 text-sm text-muted">
          or <span className="font-medium text-accent-text underline underline-offset-4">browse your computer</span> · up to 25 MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={accept}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {notice && <p className="text-sm text-muted">{notice}</p>}

      {items.length > 0 && (
        <ul className="space-y-2" aria-label="Uploaded files">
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
                {item.status === "ready" && <p className="text-xs text-muted">{formatBytes(item.size)}</p>}
                {item.status === "error" && <p className="text-xs text-red-600 dark:text-red-400">{item.error}</p>}
              </div>

              <div className="flex items-center">
                {reorderable && (
                  <>
                    <button
                      type="button"
                      onClick={() => move(item.key, -1)}
                      disabled={index === 0 || disabled}
                      aria-label={`Move ${item.name} up`}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(item.key, 1)}
                      disabled={index === items.length - 1 || disabled}
                      aria-label={`Move ${item.name} down`}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => remove(item.key)}
                  disabled={disabled}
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
    </div>
  );
}