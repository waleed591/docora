"use client";

import { useRef, useState } from "react";
import { AlertCircle, FileText, Upload, X } from "lucide-react";
import { formatBytes } from "@/lib/format";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/cn";

const ACCEPTED_EXTENSIONS = [
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png", ".webp",
];

interface PickedFile {
  id: number;
  file: File;
  error: string | null;
}

function validate(file: File): string | null {
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!ACCEPTED_EXTENSIONS.includes(ext)) return "This file type isn't supported.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > SITE.maxUploadMb * 1024 * 1024) return `Larger than the ${SITE.maxUploadMb} MB limit.`;
  return null;
}

export function UploadZone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [dragging, setDragging] = useState(false);

  function addFiles(list: FileList | File[]) {
    const picked = Array.from(list).map((file) => ({
      id: nextId.current++,
      file,
      error: validate(file),
    }));
    setFiles((prev) => [...prev, ...picked]);
  }

  function openPicker() {
    inputRef.current?.click();
  }

  const validCount = files.filter((f) => !f.error).length;

  return (
    <div className="w-full">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents: drag files here or press Enter to browse"
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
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
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "group cursor-pointer rounded-3xl border-2 border-dashed bg-surface p-8 text-center shadow-card transition-all duration-200 sm:p-12",
          dragging
            ? "scale-[1.01] border-accent bg-accent-soft shadow-pop"
            : "border-border hover:border-accent/60 hover:shadow-pop",
        )}
      >
        <div
          className={cn(
            "mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-text transition-transform duration-200",
            dragging ? "scale-110" : "group-hover:-translate-y-0.5",
          )}
        >
          <Upload className="h-7 w-7" aria-hidden />
        </div>
        <p className="mt-5 text-lg font-semibold">
          {dragging ? "Drop to add your files" : "Drag and drop your documents here"}
        </p>
        <p className="mt-1.5 text-sm text-muted">
          or <span className="font-medium text-accent-text underline underline-offset-4">browse your computer</span>
        </p>
        <p className="mt-4 text-xs text-muted">
          PDF, Word, Excel, PowerPoint, JPG, PNG, WebP · up to {SITE.maxUploadMb} MB per file
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_EXTENSIONS.join(",")}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <div aria-live="polite" className="mt-4">
        {files.length > 0 && (
          <ul className="space-y-2 text-left">
            {files.map(({ id, file, error }) => (
              <li
                key={id}
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-sm",
                  error ? "border-red-500/40" : "border-border",
                )}
              >
                {error ? (
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-500" aria-hidden />
                ) : (
                  <FileText className="h-5 w-5 shrink-0 text-accent-text" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{file.name}</p>
                  <p className={cn("text-xs", error ? "text-red-600 dark:text-red-400" : "text-muted")}>
                    {error ?? formatBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((f) => f.id !== id))}
                  aria-label={`Remove ${file.name}`}
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {validCount > 0 && (
          <p className="mt-3 text-sm text-muted">
            {validCount} file{validCount === 1 ? "" : "s"} ready. Processing tools unlock in the next build phase;
            for now your files stay in this browser tab and are not uploaded anywhere.
          </p>
        )}
      </div>
    </div>
  );
}