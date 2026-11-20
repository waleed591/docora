"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AlertCircle, ArrowRight, FileText, Upload, X } from "lucide-react";
import { setHandoff } from "@/lib/handoff";
import { isLegacyOffice, kindOf, suggestTools } from "@/lib/suggest";
import { formatBytes } from "@/lib/format";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/cn";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.doc,.xls,.ppt";
const MAX_FILES = 20;

interface PickedFile {
  id: number;
  file: File;
  error: string | null;
}

function validate(file: File): string | null {
  if (isLegacyOffice(file)) {
    return "Older .doc, .xls and .ppt files aren't supported. Save the file as .docx, .xlsx or .pptx and try again.";
  }
  if (!kindOf(file)) return "This file type isn't supported.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > SITE.maxUploadMb * 1024 * 1024) return `Larger than the ${SITE.maxUploadMb} MB limit.`;
  return null;
}

export function UploadZone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const room = Math.max(0, MAX_FILES - files.length);
    setNotice(incoming.length > room ? `Only ${MAX_FILES} files can be added at a time.` : null);
    const picked = incoming.slice(0, room).map((file) => ({
      id: nextId.current++,
      file,
      error: validate(file),
    }));
    setFiles((prev) => [...prev, ...picked]);
  }

  function openPicker() {
    inputRef.current?.click();
  }

  const valid = files.filter((f) => !f.error).map((f) => f.file);
  const suggestion = suggestTools(valid);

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
          accept={ACCEPT}
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <div aria-live="polite" className="mt-4">
        {notice && <p className="mb-3 text-sm text-muted">{notice}</p>}

        {files.length > 0 && (
          <>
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
            <div className="mt-2 text-right">
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setNotice(null);
                }}
                className="text-sm text-muted underline underline-offset-4 hover:text-foreground"
              >
                Clear all
              </button>
            </div>
          </>
        )}

        {valid.length > 0 && (
          <div className="mt-6 text-left">
            <h2 className="text-base font-semibold">What would you like to do?</h2>
            {suggestion.note && <p className="mt-1 text-sm text-muted">{suggestion.note}</p>}

            {suggestion.tools.length > 0 && (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {suggestion.tools.map((tool) => {
                  const Icon = tool.icon;
                  const href = `/tools/${tool.slug}`;
                  return (
                    <li key={tool.slug}>
                      <Link
                        href={href}
                        onClick={() => setHandoff(href, valid)}
                        className="group flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-pop"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                          <Icon className="h-[18px] w-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{tool.name}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{tool.description}</span>
                        </span>
                        <ArrowRight
                          className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-3 text-xs text-muted">Nothing is uploaded until you open a tool.</p>
          </div>
        )}
      </div>
    </div>
  );
}