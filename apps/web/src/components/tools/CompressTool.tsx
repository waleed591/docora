"use client";

import { useState } from "react";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { SizeComparison } from "@/components/tools/SizeComparison";
import { startCompress, type CompressLevel } from "@/lib/api";
import { formatBytes } from "@/lib/format";

const LEVELS = [
  { value: "low" as CompressLevel, title: "Light", text: "Best quality, smaller saving." },
  { value: "recommended" as CompressLevel, title: "Balanced", text: "Good quality, good saving." },
  { value: "strong" as CompressLevel, title: "Maximum", text: "Smallest file, photos lose some detail." },
];

export function CompressTool() {
  const [level, setLevel] = useState<CompressLevel>("recommended");

  return (
    <SinglePdfTool
      start={(file) => startCompress(file.id, level)}
      runLabel="Compress PDF"
      busyLabel="Compressing your PDF…"
      doneTitle="Your PDF is smaller"
      doneMessage={(file, job) =>
        job.result_size !== null
          ? `${formatBytes(file.size)} → ${formatBytes(job.result_size)}`
          : "Your PDF has been compressed."
      }
      resetLabel="Compress another PDF"
      optionsTitle="Compression level"
      options={() => (
        <>
          <OptionCards name="compress-level" value={level} options={LEVELS} onChange={setLevel} columns={3} />
          <p className="text-xs text-muted">
            Works best on PDFs with photos or scans. Text-only PDFs are already small and may not shrink.
          </p>
        </>
      )}
      resultExtra={(file, job) => <SizeComparison before={file.size} after={job.result_size} />}
    />
  );
}