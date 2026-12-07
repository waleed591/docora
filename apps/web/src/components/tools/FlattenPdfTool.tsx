"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startFlatten, type FlattenDpi } from "@/lib/flatten-api";

export function FlattenPdfTool() {
  const [dpi, setDpi] = useState<FlattenDpi>(200);

  return (
    <SinglePdfTool
      start={(file) => startFlatten(file.id, dpi)}
      runLabel="Flatten PDF"
      busyLabel="Flattening your PDF… this can take a minute"
      doneTitle="Your PDF is flattened"
      doneMessage={() => "Every page is now a picture, with its comments, highlights and form fields built in."}
      resetLabel="Flatten another PDF"
      options={() => (
        <>
          <Field id="flatten-dpi" label="Quality" hint="Higher is sharper, and makes a bigger file.">
            <select id="flatten-dpi" value={dpi} onChange={(e) => setDpi(Number(e.target.value) as FlattenDpi)} className={inputClass}>
              <option value={150}>Standard (150 DPI)</option>
              <option value={200}>Good (200 DPI)</option>
              <option value={300}>High (300 DPI)</option>
            </select>
          </Field>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            <li>Comments, highlights and filled-in form fields become part of the page and can no longer be edited or removed.</li>
            <li>
              <strong className="text-foreground">Text stops being selectable and searchable</strong>, and the file can get larger. Run OCR PDF
              afterwards if you need searchable text again.
            </li>
            <li>Up to 100 pages at a time. Use Split PDF first for longer documents.</li>
          </ul>
        </>
      )}
    />
  );
}