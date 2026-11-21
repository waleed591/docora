"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import type { PreviewDocument, Rotation } from "@/lib/pdf/preview-document";
import { cn } from "@/lib/cn";

/** How a selected page is shown. "view" is a plain preview with nothing to select. */
export type PickMode = "delete" | "keep" | "rotate" | "view";

const THUMBNAIL_SIDE = 360; // pixels on the longest side, sharp enough for high-density screens

/** Border colours for parts of a document, for example the pieces of a split. */
const TONES = [
  "border-sky-500 ring-2 ring-sky-500",
  "border-emerald-500 ring-2 ring-emerald-500",
  "border-amber-500 ring-2 ring-amber-500",
  "border-fuchsia-500 ring-2 ring-fuchsia-500",
  "border-orange-500 ring-2 ring-orange-500",
  "border-teal-500 ring-2 ring-teal-500",
];

/** Matching solid colours, for legends. */
export const TONE_SWATCHES = [
  "bg-sky-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-fuchsia-500",
  "bg-orange-500",
  "bg-teal-500",
];

interface Props {
  doc: PreviewDocument;
  pageNumber: number;
  rotation: Rotation;
  selected: boolean;
  mode: PickMode;
  disabled: boolean;
  onToggle: (pageNumber: number, shiftKey: boolean) => void;
  /** Text under the thumbnail. Defaults to "Page N". */
  label?: string;
  /** A part number, which gives the page that part's colour. */
  tone?: number | null;
  /** Fades the page, for pages that are left out. */
  dimmed?: boolean;
}

export const PageThumbnail = memo(function PageThumbnail({
  doc,
  pageNumber,
  rotation,
  selected,
  mode,
  disabled,
  onToggle,
  label,
  tone = null,
  dimmed = false,
}: Props) {
  const cellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<"idle" | "ready" | "error">("idle");
  const interactive = mode !== "view";

  // Only pages near the screen are drawn. Pages that scroll far away give their memory back.
  useEffect(() => {
    const cell = cellRef.current;
    if (!cell) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
        } else {
          setVisible(false);
          setStatus("idle");
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      },
      { rootMargin: "500px 0px" },
    );
    observer.observe(cell);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!visible || !canvas) return;
    const job = doc.render(pageNumber, canvas, THUMBNAIL_SIDE, rotation);
    job.promise
      .then((painted) => {
        if (painted) setStatus("ready");
      })
      .catch(() => setStatus("error"));
    return () => job.cancel();
  }, [visible, doc, pageNumber, rotation]);

  const destructive = mode === "delete";
  const toneClass = tone !== null ? TONES[tone % TONES.length] : null;

  return (
    <div
      role={interactive ? "checkbox" : undefined}
      aria-checked={interactive ? selected : undefined}
      aria-label={interactive ? `Page ${pageNumber}` : undefined}
      tabIndex={interactive && !disabled ? 0 : undefined}
      onClick={interactive && !disabled ? (e) => onToggle(pageNumber, e.shiftKey) : undefined}
      onKeyDown={
        interactive && !disabled
          ? (e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                onToggle(pageNumber, e.shiftKey);
              }
            }
          : undefined
      }
      className={cn(
        "select-none",
        interactive && !disabled && "cursor-pointer",
        disabled && "opacity-60",
        dimmed && "opacity-40",
      )}
    >
      <div
        ref={cellRef}
        className={cn(
          "relative aspect-[3/4] overflow-hidden rounded-lg border bg-surface-2 transition-shadow",
          toneClass ??
            (selected
              ? destructive
                ? "border-red-500 ring-2 ring-red-500"
                : "border-accent ring-2 ring-accent"
              : "border-border"),
          interactive && !disabled && !selected && "hover:border-accent/60",
        )}
      >
        <div className="absolute inset-0 flex items-center justify-center p-1.5">
          <canvas
            ref={canvasRef}
            className={cn(
              "max-h-full max-w-full bg-white shadow-sm",
              status !== "ready" && "invisible",
              selected && destructive && "opacity-50",
            )}
          />
        </div>

        {status === "idle" && <div aria-hidden className="absolute inset-3 animate-pulse rounded bg-surface motion-reduce:animate-none" />}
        {status === "error" && (
          <p className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-muted">Can&apos;t preview this page</p>
        )}

        {selected && destructive && (
          <div aria-hidden className="absolute inset-0 flex items-center justify-center bg-red-500/20">
            <Trash2 className="h-7 w-7 text-red-600 dark:text-red-400" />
          </div>
        )}

        {interactive && (
          <span
            aria-hidden
            className={cn(
              "absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-white",
              selected ? (destructive ? "border-red-500 bg-red-500" : "border-accent bg-accent") : "border-border bg-surface/90",
            )}
          >
            {selected && <Check className="h-3 w-3" />}
          </span>
        )}
      </div>
      <p className="mt-1.5 truncate text-center text-xs text-muted">{label ?? `Page ${pageNumber}`}</p>
    </div>
  );
});