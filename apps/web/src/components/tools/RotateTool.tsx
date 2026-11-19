"use client";

import { useState } from "react";
import { Field, inputClass, pagesLabel } from "@/components/tools/fields";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startRotate } from "@/lib/api";

type Angle = 90 | 180 | 270;

const ANGLES = [
  { value: 90 as Angle, title: "90° clockwise", text: "A quarter turn to the right." },
  { value: 180 as Angle, title: "180°", text: "Turn the page upside down." },
  { value: 270 as Angle, title: "90° anticlockwise", text: "A quarter turn to the left." },
];

export function RotateTool() {
  const [angle, setAngle] = useState<Angle>(90);
  const [pages, setPages] = useState("");

  return (
    <SinglePdfTool
      start={(file) => startRotate(file.id, angle, pages)}
      runLabel="Rotate PDF"
      busyLabel="Rotating your PDF…"
      doneTitle="Your PDF is rotated"
      doneMessage={() => (pages.trim() ? "The pages you chose have been rotated." : "Every page has been rotated.")}
      resetLabel="Rotate another PDF"
      onReset={() => setPages("")}
      options={(file) => (
        <>
          <OptionCards name="angle" value={angle} options={ANGLES} onChange={setAngle} columns={3} />
          <Field
            id="rotate-pages"
            label="Pages (optional)"
            hint={`This document has ${pagesLabel(file.pages)}. Leave blank to rotate all, or enter something like 1-3, 5.`}
          >
            <input
              id="rotate-pages"
              type="text"
              value={pages}
              onChange={(e) => setPages(e.target.value)}
              placeholder="All pages"
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </>
      )}
    />
  );
}