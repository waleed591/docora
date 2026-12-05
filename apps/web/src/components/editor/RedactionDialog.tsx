"use client";

import { useEffect, useRef } from "react";
import { ShieldAlert, X } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { describePages } from "@/lib/editor/redact";

interface Props {
  pages: number[];
  areas: number;
  /** Annotations the editor holds on the redacted pages, which will be flattened. */
  flattenedAnnotations: number;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks for confirmation before saving a file with redactions, and says plainly what will happen. */
export function RedactionDialog({ pages, areas, flattenedAnnotations, onConfirm, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="redaction-title"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="redaction-title" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <ShieldAlert className="h-5 w-5 text-red-500" aria-hidden />
            Permanently redact {areas} area{areas === 1 ? "" : "s"}?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <p className="mt-3 text-sm">
          Page{pages.length === 1 ? "" : "s"} <strong>{describePages(pages)}</strong> will be rebuilt as a picture with the black boxes painted in.
          What is under them is removed from the new file and can&apos;t be recovered from it.
        </p>

        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>
            <strong className="text-foreground">All text on those pages stops being selectable or searchable</strong>, including text outside the black
            boxes.
          </li>
          <li>Those pages are drawn at 200 DPI, so the file may get larger.</li>
          <li>Bookmarks, document properties and links between pages are not carried over to the new file.</li>
          <li>Annotations and links already in the PDF on those pages are removed.</li>
          {flattenedAnnotations > 0 && (
            <li>
              The {flattenedAnnotations} annotation{flattenedAnnotations === 1 ? "" : "s"} you added on those pages will be flattened into the picture and
              stop being annotations.
            </li>
          )}
          <li>Your original upload, and any copies you made earlier, are not changed. Only the new file is clean.</li>
        </ul>

        <p className="mt-3 text-sm text-muted">
          The server checks that each of those pages has no text or annotations left before it offers the download. Look through the saved file before you
          share it.
        </p>

        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={buttonStyles({ variant: "secondary", size: "md" })}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={buttonStyles({ size: "md" })}>
            Redact and save
          </button>
        </div>
      </div>
    </div>
  );
}