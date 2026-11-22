"use client";

import { useState } from "react";
import { LivePreview } from "@/components/pdf/LivePreview";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startPageNumbers, type NumberFormat, type NumberPosition } from "@/lib/api";
import { fetchPreviewImage } from "@/lib/preview-api";

const POSITIONS: { value: NumberPosition; label: string }[] = [
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
];

const FORMATS: { value: NumberFormat; label: string }[] = [
  { value: "page_n_of_total", label: "Page 1 of 10" },
  { value: "page_n", label: "Page 1" },
  { value: "number", label: "1" },
  { value: "n_of_total", label: "1 / 10" },
];

export function PageNumbersTool() {
  const [position, setPosition] = useState<NumberPosition>("bottom-center");
  const [format, setFormat] = useState<NumberFormat>("page_n_of_total");
  const [startText, setStartText] = useState("1");
  const [skipFirst, setSkipFirst] = useState(false);

  const start = Number(startText);
  const startValid = Number.isInteger(start) && start >= 1 && start <= 9999;

  return (
    <SinglePdfTool
      sourcePreview={false}
      start={(file) => startPageNumbers(file.id, { position, format, start, skipFirst })}
      canRun={startValid}
      runLabel="Add page numbers"
      busyLabel="Adding page numbers…"
      doneTitle="Your pages are numbered"
      doneMessage={() => "Page numbers have been added to your PDF."}
      resetLabel="Number another PDF"
      options={(file) => (
        <>
          <LivePreview
            caption="Preview, drawn by the same code that makes your file"
            enabled={startValid}
            idleMessage="Enter a start number from 1 to 9999 to see the preview."
            pages={file.pages ?? 1}
            requestKey={JSON.stringify([position, format, start, skipFirst])}
            load={(page, signal) =>
              fetchPreviewImage(
                "/api/tools/page-numbers/preview",
                { file_id: file.id, position, format, start, skip_first: skipFirst, page },
                signal,
              )
            }
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="number-position" label="Position">
              <select
                id="number-position"
                value={position}
                onChange={(e) => setPosition(e.target.value as NumberPosition)}
                className={inputClass}
              >
                {POSITIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="number-format" label="Format">
              <select
                id="number-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as NumberFormat)}
                className={inputClass}
              >
                {FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            id="number-start"
            label="Start numbering at"
            hint={startValid ? undefined : "Enter a whole number from 1 to 9999."}
          >
            <input
              id="number-start"
              type="number"
              min={1}
              max={9999}
              value={startText}
              onChange={(e) => setStartText(e.target.value)}
              className={inputClass}
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={skipFirst}
              onChange={(e) => setSkipFirst(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Leave the first page unnumbered (for a cover page)
          </label>
        </>
      )}
    />
  );
}