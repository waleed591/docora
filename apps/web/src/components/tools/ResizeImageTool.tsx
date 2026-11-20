"use client";

import { useState } from "react";
import { BatchTool } from "@/components/tools/BatchTool";
import { Field, inputClass } from "@/components/tools/fields";
import { OptionCards } from "@/components/tools/OptionCards";
import { startResizeImages, type ResizeMode } from "@/lib/image-api";

const MODES = [
  { value: "percent" as ResizeMode, title: "By percentage", text: "Scale by the same amount." },
  { value: "width" as ResizeMode, title: "By width", text: "Set the width; the height follows." },
  { value: "height" as ResizeMode, title: "By height", text: "Set the height; the width follows." },
  { value: "exact" as ResizeMode, title: "Exact size", text: "Set both. The image may be stretched." },
];

function whole(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
}

export function ResizeImageTool() {
  const [mode, setMode] = useState<ResizeMode>("percent");
  const [percentText, setPercentText] = useState("50");
  const [widthText, setWidthText] = useState("");
  const [heightText, setHeightText] = useState("");

  const percent = whole(percentText, 5, 400);
  const width = whole(widthText, 1, 20000);
  const height = whole(heightText, 1, 20000);

  const valid =
    (mode === "percent" && percent !== null) ||
    (mode === "width" && width !== null) ||
    (mode === "height" && height !== null) ||
    (mode === "exact" && width !== null && height !== null);

  return (
    <BatchTool
      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
      prompt="Drag and drop your images here"
      canRun={valid}
      start={(files) => startResizeImages(files.map((f) => f.id), { mode, percent, width, height })}
      runLabel="Resize images"
      busyLabel="Resizing your images…"
      doneTitle="Your images are resized"
      doneMessage={(files) =>
        `Resized ${files.length} image${files.length === 1 ? "" : "s"}.${
          files.length > 1 ? " They are bundled into a ZIP file." : ""
        }`
      }
      resetLabel="Resize more images"
      optionsTitle="New size"
      options={(files) => (
        <>
          <OptionCards name="resize-mode" value={mode} options={MODES} onChange={setMode} />

          {mode === "percent" && (
            <Field id="resize-percent" label="Percentage" hint="From 5 to 400. 50 makes the image half its size.">
              <input
                id="resize-percent"
                type="text"
                inputMode="numeric"
                value={percentText}
                onChange={(e) => setPercentText(e.target.value)}
                className={inputClass}
              />
            </Field>
          )}

          {(mode === "width" || mode === "exact") && (
            <Field id="resize-width" label="Width (pixels)" hint="From 1 to 20,000.">
              <input
                id="resize-width"
                type="text"
                inputMode="numeric"
                value={widthText}
                onChange={(e) => setWidthText(e.target.value)}
                className={inputClass}
              />
            </Field>
          )}

          {(mode === "height" || mode === "exact") && (
            <Field id="resize-height" label="Height (pixels)" hint="From 1 to 20,000.">
              <input
                id="resize-height"
                type="text"
                inputMode="numeric"
                value={heightText}
                onChange={(e) => setHeightText(e.target.value)}
                className={inputClass}
              />
            </Field>
          )}

          {files.length > 1 && mode !== "percent" && (
            <p className="text-xs text-muted">This size is applied to every image you added.</p>
          )}
        </>
      )}
    />
  );
}