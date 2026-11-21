"use client";

import { useState } from "react";
import { PagePicker } from "@/components/pdf/PagePicker";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startRotate } from "@/lib/api";
import { pagesToRanges } from "@/lib/pdf/page-ranges";

type Angle = 90 | 180 | 270;

const ANGLES = [
  { value: 90 as Angle, title: "90° clockwise", text: "A quarter turn to the right." },
  { value: 180 as Angle, title: "180°", text: "Turn the page upside down." },
  { value: 270 as Angle, title: "90° anticlockwise", text: "A quarter turn to the left." },
];

export function RotateTool() {
  const [angle, setAngle] = useState<Angle>(90);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  return (
    <SinglePdfTool
      start={(file) => startRotate(file.id, angle, pagesToRanges(selected))}
sourcePreview={false}
runLabel="Rotate PDF"
      busyLabel="Rotating your PDF…"
      doneTitle="Your PDF is rotated"
      doneMessage={() => (selected.size > 0 ? "The pages you chose have been rotated." : "Every page has been rotated.")}
      resetLabel="Rotate another PDF"
      onFileChange={() => setSelected(new Set())}
      onReset={() => setSelected(new Set())}
      options={(file, localFile, busy) => (
        <>
          <OptionCards name="angle" value={angle} options={ANGLES} onChange={setAngle} columns={3} />
          <PagePicker
            file={localFile}
            totalPages={file.pages}
            selected={selected}
            onChange={setSelected}
            mode="rotate"
            rotation={angle}
            emptyMeansAll
            disabled={busy}
            summary={
              selected.size === 0
                ? "No pages selected, so every page will be rotated. Select pages to rotate only those."
                : `${selected.size} page${selected.size === 1 ? "" : "s"} will be rotated.`
            }
          />
        </>
      )}
    />
  );
}