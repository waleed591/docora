"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startPdfToPowerPoint, type PowerPointDpi, type PowerPointMode } from "@/lib/convert-api";

export function PdfToPowerPointTool() {
  const [mode, setMode] = useState<PowerPointMode>("pictures");
  const [dpi, setDpi] = useState<PowerPointDpi>(150);

  return (
    <SinglePdfTool
      start={(file) => startPdfToPowerPoint(file.id, mode, dpi)}
      runLabel="Convert to PowerPoint"
      busyLabel="Building your slides… this can take a minute"
      doneTitle="Your presentation is ready"
      doneMessage={() => (mode === "pictures" ? "One slide per page, with the page text in the speaker notes." : "One slide per page, with editable text boxes.")}
      resetLabel="Convert another PDF"
      previewResult={false}
      options={() => (
        <>
          <Field id="ppt-mode" label="Slides">
            <select id="ppt-mode" value={mode} onChange={(e) => setMode(e.target.value as PowerPointMode)} className={inputClass}>
              <option value="pictures">Exact look (each page is a picture)</option>
              <option value="text">Editable text (approximate layout)</option>
            </select>
          </Field>
          {mode === "pictures" && (
            <Field id="ppt-dpi" label="Picture quality" hint="Higher is sharper and makes a bigger file.">
              <select id="ppt-dpi" value={dpi} onChange={(e) => setDpi(Number(e.target.value) as PowerPointDpi)} className={inputClass}>
                <option value={100}>Standard (100 DPI)</option>
                <option value={150}>Good (150 DPI)</option>
                <option value={200}>High (200 DPI)</option>
              </select>
            </Field>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            {mode === "pictures" ? (
              <li>Each slide looks exactly like its page, but you can&apos;t edit the text on it. The page text is in the speaker notes.</li>
            ) : (
              <li>
                Text is placed in boxes where it was on the page, so you can edit it. Fonts and colours aren&apos;t kept, and text may wrap differently. Scans have
                no text, so use the picture mode for them.
              </li>
            )}
            <li>Up to 100 pages at a time. Animations and transitions aren&apos;t added.</li>
          </ul>
        </>
      )}
    />
  );
}