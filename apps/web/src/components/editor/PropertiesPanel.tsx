"use client";

import { useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Trash2, Underline, type LucideIcon } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import type { DrawStyle, ObjectPatch } from "@/lib/editor/objects";
import { MAX_STROKE, MIN_STROKE } from "@/lib/editor/shapes";
import { isLatinText, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE, normalizeText } from "@/lib/editor/text-rules";
import type { BoxObject, EditObject, TextAlign, TextObject, Tool } from "@/lib/editor/types";
import { cn } from "@/lib/cn";

const SWATCHES = ["#000000", "#d11a2a", "#1a56d1", "#14833b", "#c46a00"];
const field = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm disabled:opacity-60";

const TOOL_NAMES: Partial<Record<Tool, string>> = {
  line: "line",
  arrow: "arrow",
  rect: "rectangle",
  ellipse: "ellipse",
  pen: "freehand stroke",
};

function SizeField({ value, disabled, onValid }: { value: number; disabled: boolean; onValid: (size: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id="editor-size"
      type="number"
      min={MIN_SIZE}
      max={MAX_SIZE}
      step={0.5}
      value={draft ?? String(value)}
      disabled={disabled}
      onFocus={() => setDraft(String(value))}
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        setDraft(event.target.value);
        const parsed = Number(event.target.value);
        if (event.target.value !== "" && Number.isFinite(parsed) && parsed >= MIN_SIZE && parsed <= MAX_SIZE) onValid(parsed);
      }}
      className={field}
    />
  );
}

function ColorControl({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (color: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-background p-1 disabled:opacity-60"
        />
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            disabled={disabled}
            aria-label={`Use colour ${swatch}`}
            onClick={() => onChange(swatch)}
            className="h-7 w-7 rounded-full border border-border disabled:opacity-60"
            style={{ backgroundColor: swatch }}
          />
        ))}
      </div>
    </div>
  );
}

function WidthControl({ id, value, disabled, onChange }: { id: string; value: number; disabled: boolean; onChange: (width: number) => void }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        Thickness: {value} pt
      </label>
      <input
        id={id}
        type="range"
        min={MIN_STROKE}
        max={MAX_STROKE}
        step={0.5}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1.5 w-full accent-[var(--accent)]"
      />
    </div>
  );
}

function Toggle({
  label,
  pressed,
  disabled,
  onClick,
  icon: Icon,
}: {
  label: string;
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: LucideIcon;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-60",
        pressed && "border-accent bg-accent-soft text-accent-text",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}

function FillControl({
  filled,
  color,
  disabled,
  onFilled,
  onColor,
}: {
  filled: boolean;
  color: string;
  disabled: boolean;
  onFilled: (filled: boolean) => void;
  onColor: (color: string) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={filled}
          disabled={disabled}
          onChange={(event) => onFilled(event.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Fill the shape
      </label>
      {filled && <ColorControl id="editor-fill" label="Fill colour" value={color} disabled={disabled} onChange={onColor} />}
    </div>
  );
}

function TextControls({
  selected,
  disabled,
  onChange,
}: {
  selected: TextObject;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
}) {
  const aligns: Array<{ value: TextAlign; label: string; icon: LucideIcon }> = [
    { value: "left", label: "Align left", icon: AlignLeft },
    { value: "center", label: "Align centre", icon: AlignCenter },
    { value: "right", label: "Align right", icon: AlignRight },
  ];
  return (
    <>
      <div>
        <label htmlFor="editor-text-input" className="block text-sm font-medium">
          Text
        </label>
        <textarea
          id="editor-text-input"
          value={selected.text}
          rows={4}
          maxLength={MAX_TEXT_LENGTH}
          disabled={disabled}
          onChange={(event) => onChange({ text: normalizeText(event.target.value) }, `text:${selected.id}`)}
          className="mt-1.5 w-full rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
        />
        {!isLatinText(selected.text) && (
          <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
            Some characters can&apos;t be saved yet. Only Latin letters, numbers and common symbols work, so saving is
            switched off until they&apos;re removed.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="editor-size" className="block text-sm font-medium">
          Size (points)
        </label>
        <div className="mt-1.5">
          <SizeField key={selected.id} value={selected.size} disabled={disabled} onValid={(size) => onChange({ size }, `size:${selected.id}`)} />
        </div>
      </div>

      <ColorControl
        id="editor-color"
        label="Colour"
        value={selected.color}
        disabled={disabled}
        onChange={(color) => onChange({ color }, `color:${selected.id}`)}
      />

      <div>
        <p className="text-sm font-medium">Style</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Toggle label="Bold" icon={Bold} pressed={selected.bold} disabled={disabled} onClick={() => onChange({ bold: !selected.bold }, `bold:${selected.id}`)} />
          <Toggle label="Italic" icon={Italic} pressed={selected.italic} disabled={disabled} onClick={() => onChange({ italic: !selected.italic }, `italic:${selected.id}`)} />
          <Toggle label="Underline" icon={Underline} pressed={selected.underline} disabled={disabled} onClick={() => onChange({ underline: !selected.underline }, `underline:${selected.id}`)} />
          <span aria-hidden className="mx-1 h-6 w-px bg-border" />
          {aligns.map((align) => (
            <Toggle
              key={align.value}
              label={align.label}
              icon={align.icon}
              pressed={selected.align === align.value}
              disabled={disabled}
              onClick={() => onChange({ align: align.value }, `align:${selected.id}`)}
            />
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">Alignment applies to the lines of a multi-line text box.</p>
      </div>
    </>
  );
}

function ShapeControls({
  selected,
  drawStyle,
  disabled,
  onChange,
}: {
  selected: Exclude<EditObject, TextObject>;
  drawStyle: DrawStyle;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
}) {
  const id = selected.id;
  const box = selected.type === "rect" || selected.type === "ellipse" ? (selected as BoxObject) : null;
  return (
    <>
      <ColorControl
        id="editor-color"
        label={box ? "Outline colour" : "Colour"}
        value={selected.color}
        disabled={disabled}
        onChange={(color) => onChange({ color }, `color:${id}`)}
      />
      <WidthControl id="editor-width" value={selected.width} disabled={disabled} onChange={(width) => onChange({ width }, `width:${id}`)} />
      {box && (
        <FillControl
          filled={box.fill !== null}
          color={box.fill ?? drawStyle.fillColor}
          disabled={disabled}
          onFilled={(filled) => onChange({ fill: filled ? (box.fill ?? drawStyle.fillColor) : null }, `fill:${id}`)}
          onColor={(fill) => onChange({ fill }, `fill:${id}`)}
        />
      )}
    </>
  );
}

interface Props {
  tool: Tool;
  selected: EditObject | null;
  drawStyle: DrawStyle;
  onDrawStyle: (patch: Partial<DrawStyle>) => void;
  textBoxCount: number;
  drawingCount: number;
  pageCount: number;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
  onDelete: () => void;
}

export function PropertiesPanel({
  tool,
  selected,
  drawStyle,
  onDrawStyle,
  textBoxCount,
  drawingCount,
  pageCount,
  disabled,
  onChange,
  onDelete,
}: Props) {
  const drawing = TOOL_NAMES[tool];
  const total = textBoxCount + drawingCount;

  return (
    <aside
      aria-label="Properties"
      className="max-h-72 w-full shrink-0 overflow-y-auto border-t border-border bg-surface p-4 lg:max-h-none lg:w-72 lg:border-l lg:border-t-0"
    >
      <h2 className="text-sm font-semibold">Properties</h2>

      {selected ? (
        <div className="mt-3 space-y-4">
          {selected.type === "text" ? (
            <TextControls selected={selected} disabled={disabled} onChange={onChange} />
          ) : (
            <ShapeControls selected={selected} drawStyle={drawStyle} disabled={disabled} onChange={onChange} />
          )}

          <p className="text-xs text-muted">Page {selected.page}</p>

          <button type="button" onClick={onDelete} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete
          </button>
        </div>
      ) : drawing ? (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-muted">
            Drag on a page to draw a {drawing}. Hold Shift for straight angles, squares and circles.
          </p>
          <ColorControl
            id="editor-draw-color"
            label={tool === "rect" || tool === "ellipse" ? "Outline colour" : "Colour"}
            value={drawStyle.color}
            disabled={disabled}
            onChange={(color) => onDrawStyle({ color })}
          />
          <WidthControl id="editor-draw-width" value={drawStyle.width} disabled={disabled} onChange={(width) => onDrawStyle({ width })} />
          {(tool === "rect" || tool === "ellipse") && (
            <FillControl
              filled={drawStyle.filled}
              color={drawStyle.fillColor}
              disabled={disabled}
              onFilled={(filled) => onDrawStyle({ filled })}
              onColor={(fillColor) => onDrawStyle({ fillColor })}
            />
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3 text-sm text-muted">
          {tool === "text" && <p>Click anywhere on a page to add a text box there.</p>}
          {tool === "eraser" && <p>Click a mark you added to remove it, or hold the button and sweep across several. This only removes things you added.</p>}
          {tool === "select" && (
            <p>
              Click something to change it. Drag it to move it, and drag the round handles on a line, arrow, rectangle or ellipse to resize
              it. With it selected, the arrow keys nudge it (hold Shift for bigger steps) and Delete removes it.
            </p>
          )}
          <p>
            {total === 0
              ? "Nothing added yet."
              : `${textBoxCount} text box${textBoxCount === 1 ? "" : "es"} and ${drawingCount} drawing${drawingCount === 1 ? "" : "s"} on ${pageCount} page${pageCount === 1 ? "" : "s"}.`}
          </p>
        </div>
      )}

      <p className="mt-6 border-t border-border pt-3 text-xs text-muted">
        Everything you add sits on top of the page, with text above drawings. Text that is already in the PDF can&apos;t be edited here.
      </p>
    </aside>
  );
}