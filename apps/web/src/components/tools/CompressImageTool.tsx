"use client";

import { useState } from "react";
import { BatchTool } from "@/components/tools/BatchTool";
import { OptionCards } from "@/components/tools/OptionCards";
import { formatBytes } from "@/lib/format";
import { startCompressImages, type CompressImageLevel } from "@/lib/image-api";

const LEVELS = [
  { value: "low" as CompressImageLevel, title: "Light", text: "Best quality, smaller saving." },
  { value: "recommended" as CompressImageLevel, title: "Balanced", text: "Good quality, good saving." },
  { value: "strong" as CompressImageLevel, title: "Maximum", text: "Smallest files, some visible loss." },
];

export function CompressImageTool() {
  const [level, setLevel] = useState<CompressImageLevel>("recommended");

  return (
    <BatchTool
      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
      prompt="Drag and drop your images here"
      start={(files) => startCompressImages(files.map((f) => f.id), level)}
      runLabel="Compress images"
      busyLabel="Compressing your images…"
      doneTitle="Your images are smaller"
      doneMessage={(files, job) => {
        const before = files.reduce((sum, f) => sum + f.size, 0);
        const after = job.result_size;
        if (after === null) return "Your images have been compressed.";
        const saved = Math.max(0, Math.round((1 - after / before) * 100));
        return `${formatBytes(before)} → ${formatBytes(after)} (${saved}% smaller)${
          files.length > 1 ? ". Several images are bundled into a ZIP file." : ""
        }`;
      }}
      resetLabel="Compress more images"
      optionsTitle="Compression level"
      options={() => (
        <>
          <OptionCards name="image-compress-level" value={level} options={LEVELS} onChange={setLevel} columns={3} />
          <p className="text-xs text-muted">
            Photos shrink the most. An image that can&apos;t be made smaller is returned unchanged. Compressing removes
            camera details such as location and orientation tags; the image is rotated to match, so it looks the same.
            At the Maximum level PNG images are reduced to 256 colours, which can show on smooth gradients.
          </p>
        </>
      )}
    />
  );
}