"use client";

import { useState } from "react";
import { LivePreview } from "@/components/pdf/LivePreview";
import { Field, inputClass } from "@/components/tools/fields";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { startWatermark, type WatermarkOptions } from "@/lib/api";
import { fetchPreviewImage } from "@/lib/preview-api";

type Layout = WatermarkOptions["layout"];
type Size = WatermarkOptions["size"];
type Color = WatermarkOptions["color"];

const LAYOUTS = [
  { value: "diagonal" as Layout, title: "Diagonal", text: "Across the page at 45°." },
  { value: "horizontal" as Layout, title: "Horizontal", text: "Straight across the middle." },
];

const SIZES = [
  { value: "small" as Size, title: "Small", text: "Subtle." },
  { value: "medium" as Size, title: "Medium", text: "Balanced." },
  { value: "large" as Size, title: "Large", text: "Fills the page." },
];

const COLORS = [
  { value: "grey" as Color, title: "Grey", text: "Neutral." },
  { value: "red" as Color, title: "Red", text: "Stands out." },
  { value: "blue" as Color, title: "Blue", text: "Calm." },
];

export function WatermarkTool() {
  const [text, setText] = useState("");
  const [layout, setLayout] = useState<Layout>("diagonal");
  const [size, setSize] = useState<Size>("medium");
  const [color, setColor] = useState<Color>("grey");
  const [opacity, setOpacity] = useState(30);

  const trimmed = text.trim();

  return (
    <SinglePdfTool
      sourcePreview={false}
      start={(file) => startWatermark(file.id, { text: trimmed, layout, size, color, opacity })}
      canRun={trimmed.length > 0}
      runLabel="Add watermark"
      busyLabel="Adding your watermark…"
      doneTitle="Your PDF is watermarked"
      doneMessage={() => "The watermark has been added to every page."}
      resetLabel="Watermark another PDF"
      onReset={() => setText("")}
      options={(file) => (
        <>
          <LivePreview
            caption="Preview, drawn by the same code that makes your file"
            enabled={trimmed.length > 0}
            idleMessage="Type the watermark text to see how it will look."
            pages={file.pages ?? 1}
            requestKey={JSON.stringify([trimmed, layout, size, color, opacity])}
            load={(page, signal) =>
              fetchPreviewImage(
                "/api/tools/watermark-pdf/preview",
                { file_id: file.id, text: trimmed, layout, size, color, opacity, page },
                signal,
              )
            }
          />

          <Field
            id="watermark-text"
            label="Watermark text"
            hint="Letters, numbers and common symbols from Western European languages. Other scripts are not supported yet."
          >
            <input
              id="watermark-text"
              type="text"
              maxLength={60}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="CONFIDENTIAL"
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <OptionCards name="watermark-layout" value={layout} options={LAYOUTS} onChange={setLayout} />
          <OptionCards name="watermark-size" value={size} options={SIZES} onChange={setSize} columns={3} />
          <OptionCards name="watermark-color" value={color} options={COLORS} onChange={setColor} columns={3} />

          <div>
            <label htmlFor="watermark-opacity" className="block text-sm font-medium">
              Opacity: {opacity}%
            </label>
            <input
              id="watermark-opacity"
              type="range"
              min={10}
              max={100}
              step={5}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="mt-2 w-full accent-[var(--accent)]"
            />
          </div>
        </>
      )}
    />
  );
}