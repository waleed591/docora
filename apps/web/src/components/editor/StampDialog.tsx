"use client";

import { useEffect, useRef, useState } from "react";
import { Stamp, X } from "lucide-react";
import { LivePreview } from "@/components/pdf/LivePreview";
import { buttonStyles } from "@/components/ui/button-styles";
import {
  COLOR_OPTIONS,
  DEFAULT_NUMBERS,
  DEFAULT_WATERMARK,
  FORMAT_OPTIONS,
  LAYOUT_OPTIONS,
  MAX_OPACITY,
  MAX_START,
  MAX_WATERMARK_LENGTH,
  MIN_OPACITY,
  NO_STAMPS,
  POSITION_OPTIONS,
  SIZE_OPTIONS,
  cleanWatermarkText,
  clampOpacity,
  watermarkProblem,
  type NumberFormat,
  type NumberPosition,
  type Stamps,
  type WatermarkColor,
  type WatermarkLayout,
  type WatermarkSize,
} from "@/lib/editor/stamps";
import { fetchPreviewImage } from "@/lib/preview-api";

interface Props {
  /** The uploaded PDF, which the live previews are drawn from. */
  fileId: string;
  pageCount: number;
  stamps: Stamps;
  onApply: (stamps: Stamps) => void;
  onClose: () => void;
}

const inputClass = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";

function SelectField<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)} className={`${inputClass} mt-1.5`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Sets a watermark and page numbers for the whole document. They are added when the file is saved. */
export function StampDialog({ fileId, pageCount, stamps, onApply, onClose }: Props) {
  const [markOn, setMarkOn] = useState(stamps.watermark !== null);
  const [mark, setMark] = useState(stamps.watermark ?? DEFAULT_WATERMARK);
  const [numbersOn, setNumbersOn] = useState(stamps.numbers !== null);
  const [numbers, setNumbers] = useState(stamps.numbers ?? DEFAULT_NUMBERS);
  const [startText, setStartText] = useState(String((stamps.numbers ?? DEFAULT_NUMBERS).start));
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

  const markProblem = markOn ? watermarkProblem(mark) : null;
  const startValue = Number(startText);
  const startValid = Number.isInteger(startValue) && startValue >= 1 && startValue <= MAX_START;
  const startProblem = numbersOn && !startValid ? `Enter a whole number from 1 to ${MAX_START}.` : null;
  const canApply = (markOn || numbersOn) && markProblem === null && startProblem === null;

  function apply() {
    onApply({
      watermark: markOn ? { ...mark, text: cleanWatermarkText(mark.text), opacity: clampOpacity(mark.opacity) } : null,
      numbers: numbersOn ? { ...numbers, start: startValue } : null,
    });
  }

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
        aria-labelledby="stamp-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <h2 id="stamp-title" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Stamp className="h-5 w-5" aria-hidden />
            Watermark and page numbers
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-5 pb-2">
          <section className="space-y-3" aria-label="Watermark">
            <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={markOn} onChange={(event) => setMarkOn(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              Add a watermark to every page
            </label>
            {markOn && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3">
                  <div>
                    <label htmlFor="stamp-text" className="block text-sm font-medium">
                      Watermark text
                    </label>
                    <input
                      id="stamp-text"
                      type="text"
                      value={mark.text}
                      maxLength={MAX_WATERMARK_LENGTH}
                      autoComplete="off"
                      onChange={(event) => setMark({ ...mark, text: event.target.value })}
                      className={`${inputClass} mt-1.5`}
                    />
                    {markProblem && (
                      <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                        {markProblem}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <SelectField<WatermarkLayout> id="stamp-layout" label="Layout" value={mark.layout} options={LAYOUT_OPTIONS} onChange={(layout) => setMark({ ...mark, layout })} />
                    <SelectField<WatermarkSize> id="stamp-size" label="Size" value={mark.size} options={SIZE_OPTIONS} onChange={(size) => setMark({ ...mark, size })} />
                    <SelectField<WatermarkColor> id="stamp-color" label="Colour" value={mark.color} options={COLOR_OPTIONS} onChange={(color) => setMark({ ...mark, color })} />
                  </div>
                  <div>
                    <label htmlFor="stamp-opacity" className="block text-sm font-medium">
                      Opacity: {mark.opacity}%
                    </label>
                    <input
                      id="stamp-opacity"
                      type="range"
                      min={MIN_OPACITY}
                      max={MAX_OPACITY}
                      step={5}
                      value={mark.opacity}
                      onChange={(event) => setMark({ ...mark, opacity: Number(event.target.value) })}
                      className="mt-1.5 w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
                <LivePreview
                  caption="A page with the watermark, drawn by the code that saves your file"
                  enabled={markProblem === null}
                  pages={pageCount}
                  requestKey={JSON.stringify(["watermark", fileId, { ...mark, text: cleanWatermarkText(mark.text) }])}
                  load={(page, signal) =>
                    fetchPreviewImage(
                      "/api/tools/watermark-pdf/preview",
                      {
                        file_id: fileId,
                        text: cleanWatermarkText(mark.text),
                        layout: mark.layout,
                        size: mark.size,
                        color: mark.color,
                        opacity: clampOpacity(mark.opacity),
                        page,
                      },
                      signal,
                    )
                  }
                />
              </div>
            )}
          </section>

          <section className="space-y-3 border-t border-border pt-5" aria-label="Page numbers">
            <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={numbersOn} onChange={(event) => setNumbersOn(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              Add page numbers
            </label>
            {numbersOn && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <SelectField<NumberPosition> id="stamp-position" label="Position" value={numbers.position} options={POSITION_OPTIONS} onChange={(position) => setNumbers({ ...numbers, position })} />
                    <SelectField<NumberFormat> id="stamp-format" label="Format" value={numbers.format} options={FORMAT_OPTIONS} onChange={(format) => setNumbers({ ...numbers, format })} />
                  </div>
                  <div>
                    <label htmlFor="stamp-start" className="block text-sm font-medium">
                      Start numbering at
                    </label>
                    <input
                      id="stamp-start"
                      type="text"
                      inputMode="numeric"
                      value={startText}
                      onChange={(event) => setStartText(event.target.value)}
                      className={`${inputClass} mt-1.5 w-28`}
                    />
                    {startProblem && (
                      <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                        {startProblem}
                      </p>
                    )}
                  </div>
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={numbers.skipFirst}
                      onChange={(event) => setNumbers({ ...numbers, skipFirst: event.target.checked })}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    Leave the first page without a number
                  </label>
                </div>
                <LivePreview
                  caption="A page with its number, drawn by the code that saves your file"
                  enabled={startProblem === null}
                  pages={pageCount}
                  requestKey={JSON.stringify(["numbers", fileId, numbers, startText])}
                  load={(page, signal) =>
                    fetchPreviewImage(
                      "/api/tools/page-numbers/preview",
                      {
                        file_id: fileId,
                        position: numbers.position,
                        format: numbers.format,
                        start: startValid ? startValue : 1,
                        skip_first: numbers.skipFirst,
                        page,
                      },
                      signal,
                    )
                  }
                />
              </div>
            )}
          </section>

          <ul className="list-disc space-y-1 pb-2 pl-5 text-xs text-muted">
            <li>They are added to every page when you save, underneath everything else you add. They aren&apos;t drawn in the editor view.</li>
            <li>The previews show the original page, without your other edits.</li>
            <li>On a page you redact, they become part of the picture, like everything else on it.</li>
            <li>Watermark text can use Latin letters, numbers and common symbols only.</li>
          </ul>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border p-5 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => {
              onApply(NO_STAMPS);
            }}
            disabled={!stamps.watermark && !stamps.numbers}
            className={buttonStyles({ variant: "ghost", size: "sm" })}
          >
            Remove both
          </button>
          <button type="button" onClick={onClose} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            Cancel
          </button>
          <button type="button" onClick={apply} disabled={!canApply} className={buttonStyles({ size: "sm" })}>
            Use these on save
          </button>
        </div>
      </div>
    </div>
  );
}