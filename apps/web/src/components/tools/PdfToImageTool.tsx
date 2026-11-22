"use client";

import { useState } from "react";
import { PagePicker } from "@/components/pdf/PagePicker";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startPdfToImages } from "@/lib/api";
import { pagesToRanges } from "@/lib/pdf/page-ranges";

type Dpi = 72 | 150 | 300;

const RESOLUTIONS = [
  { value: 72 as Dpi, title: "Screen", text: "Smallest files, fine for viewing." },
  { value: 150 as Dpi, title: "Standard", text: "Good for most uses." },
  { value: 300 as Dpi, title: "High quality", text: "For printing. Larger files." },
];

export function PdfToImageTool({ format }: { format: "jpg" | "png" }) {
  const [dpi, setDpi] = useState<Dpi>(150);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const label = format.toUpperCase();

  return (
    <SinglePdfTool
      sourcePreview={false}
      start={(file) => startPdfToImages(file.id, format, dpi, pagesToRanges(selected))}
      runLabel={`Convert to ${label}`}
      busyLabel={`Creating ${label} images…`}
      doneTitle="Your images are ready"
      doneMessage={(_file, job) =>
        job.result_name?.endsWith(".zip")
          ? "Several pages are bundled into a ZIP file."
          : "Your page has been converted."
      }
      resetLabel="Convert another PDF"
      onFileChange={() => setSelected(new Set())}
      onReset={() => setSelected(new Set())}
      optionsTitle="Pages and quality"
      options={(file, localFile, busy) => (
        <>
          <OptionCards name="resolution" value={dpi} options={RESOLUTIONS} onChange={setDpi} columns={3} />
          <PagePicker
            file={localFile}
            totalPages={file.pages}
            selected={selected}
            onChange={setSelected}
            mode="keep"
            disabled={busy}
            summary={
              selected.size === 0
                ? "No pages selected, so every page will be converted (up to 100 per run). Select pages to convert only those."
                : `${selected.size} page${selected.size === 1 ? "" : "s"} will be converted.`
            }
          />
        </>
      )}
    />
  );
}