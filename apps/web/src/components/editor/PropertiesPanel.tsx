"use client";

import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  Copy,
  Italic,
  Lock,
  RotateCcw,
  RotateCw,
  Trash2,
  Underline,
  Unlock,
  type LucideIcon,
} from "lucide-react";
import { AnnotationControls, MarkupToolPanel } from "@/components/editor/AnnotationControls";
import { buttonStyles } from "@/components/ui/button-styles";
import { MAX_CROP_SUM, MAX_IMAGE_SIZE, MIN_IMAGE_SIZE, normalizeAngle, setCrop, setImageSize } from "@/lib/editor/images";
import { isMarkupTool } from "@/lib/editor/markup";
import { FONT_OPTIONS, type EditorFont } from "@/lib/editor/fonts";
import { describeCounts, type DrawStyle, type ObjectPatch } from "@/lib/editor/objects";
import { MAX_REDACT_PAGES, MAX_REDACT_RECTS } from "@/lib/editor/redact";
import { MAX_STROKE, MIN_STROKE } from "@/lib/editor/shapes";
import { isLatinText, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE, normalizeText } from "@/lib/editor/text-rules";
import type {
  BoxObject,
  Crop,
  EditObject,
  ImageObject,
  MarkupKind,
  ReplaceTextObject,
  ShapeObject,
  TextAlign,
  TextObject,
  Tool,
} from "@/lib/editor/types";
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

function NumberField({
  id,
  label,
  value,
  min,
  max,
  step,
  disabled,
  onValid,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onValid: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        disabled={disabled}
        onFocus={() => setDraft(String(value))}
        onBlur={() => setDraft(null)}
        onChange={(event) => {
          setDraft(event.target.value);
          const parsed = Number(event.target.value);
          if (event.target.value !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) onValid(parsed);
        }}
        className={cn(field, "mt-1.5")}
      />
    </div>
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

function ReplaceTextControls({
  selected,
  disabled,
  onChange,
}: {
  selected: ReplaceTextObject;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
}) {
  const aligns: Array<{ value: TextAlign; label: string; icon: LucideIcon }> = [
    { value: "left", label: "Align left", icon: AlignLeft },
    { value: "center", label: "Align centre", icon: AlignCenter },
    { value: "right", label: "Align right", icon: AlignRight },
  ];
  const dx = selected.dx ?? 0;
  const dy = selected.dy ?? 0;
  const moved = dx !== 0 || dy !== 0;

  return (
    <>
      <div>
        <label htmlFor="editor-text-input" className="block text-sm font-medium">
          Replacement text
        </label>
        <textarea
          id="editor-text-input"
          value={selected.text}
          rows={4}
          maxLength={MAX_TEXT_LENGTH}
          spellCheck={false}
          disabled={disabled}
          onChange={(event) => onChange({ text: normalizeText(event.target.value) }, `retext:${selected.id}`)}
          className="mt-1.5 w-full resize-y rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
        />
        {!isLatinText(selected.text) && (
          <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
            Some characters can&apos;t be saved yet. Only Latin letters, numbers and common symbols work, so saving is
            switched off until they&apos;re removed.
          </p>
        )}
      </div>

      <NumberField
        key={selected.id}
        id="replacement-size"
        label="Size (points)"
        value={selected.size ?? 11}
        min={MIN_SIZE}
        max={MAX_SIZE}
        step={0.5}
        disabled={disabled}
        onValid={(size) => onChange({ size }, `size:${selected.id}`)}
      />

      <ColorControl
        id="replacement-color"
        label="Colour"
        value={selected.color ?? "#000000"}
        disabled={disabled}
        onChange={(color) => onChange({ color }, `color:${selected.id}`)}
      />

      <div>
        <label htmlFor="replacement-font" className="block text-sm font-medium">
          Font
        </label>
        <select
          id="replacement-font"
          value={selected.font ?? "helvetica"}
          disabled={disabled}
          onChange={(event) => onChange({ font: event.target.value as EditorFont }, `font:${selected.id}`)}
          className={`${field} mt-1.5`}
        >
          {FONT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="mt-3 text-sm font-medium">Style</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Toggle
            label="Bold"
            icon={Bold}
            pressed={Boolean(selected.bold)}
            disabled={disabled}
            onClick={() => onChange({ bold: !selected.bold }, `bold:${selected.id}`)}
          />
          <Toggle
            label="Italic"
            icon={Italic}
            pressed={Boolean(selected.italic)}
            disabled={disabled}
            onClick={() => onChange({ italic: !selected.italic }, `italic:${selected.id}`)}
          />
          <Toggle
            label="Underline"
            icon={Underline}
            pressed={Boolean(selected.underline)}
            disabled={disabled}
            onClick={() => onChange({ underline: !selected.underline }, `underline:${selected.id}`)}
          />
          <span aria-hidden className="mx-1 h-6 w-px bg-border" />
          {aligns.map((align) => (
            <Toggle
              key={align.value}
              label={align.label}
              icon={align.icon}
              pressed={(selected.align ?? "left") === align.value}
              disabled={disabled}
              onClick={() => onChange({ align: align.value }, `align:${selected.id}`)}
            />
          ))}
        </div>
      </div>

      {moved && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs">
          <span className="text-muted">
            Moved by ({Math.round(dx)}, {Math.round(dy)}) pt
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ dx: 0, dy: 0 }, null)}
            className="font-medium text-accent-text underline-offset-2 hover:underline disabled:opacity-50"
          >
            Reset position
          </button>
        </div>
      )}

      <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">
        When you save, the original line under this box is removed and replaced with this text using the font, size,
        colour and style chosen above. Drag the box on the page to move the replacement.
      </p>
    </>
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
          spellCheck={false}
          disabled={disabled}
          onChange={(event) => onChange({ text: normalizeText(event.target.value) }, `text:${selected.id}`)}
          className="mt-1.5 w-full resize-y rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
        />
        {!isLatinText(selected.text) && (
          <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
            Some characters can&apos;t be saved yet. Only Latin letters, numbers and common symbols work, so saving is
            switched off until they&apos;re removed.
          </p>
        )}
      </div>

      <NumberField
        key={selected.id}
        id="editor-size"
        label="Size (points)"
        value={selected.size}
        min={MIN_SIZE}
        max={MAX_SIZE}
        step={0.5}
        disabled={disabled}
        onValid={(size) => onChange({ size }, `size:${selected.id}`)}
      />

      <ColorControl
        id="editor-color"
        label="Colour"
        value={selected.color}
        disabled={disabled}
        onChange={(color) => onChange({ color }, `color:${selected.id}`)}
      />

      <div>
        <label htmlFor="editor-font" className="block text-sm font-medium">
          Font
        </label>
        <select
          id="editor-font"
          value={selected.font ?? "helvetica"}
          disabled={disabled}
          onChange={(event) => onChange({ font: event.target.value as EditorFont }, `font:${selected.id}`)}
          className={`${field} mt-1.5`}
        >
          {FONT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="mt-3 text-sm font-medium">Style</p>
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
  selected: ShapeObject;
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

const round1 = (value: number) => Math.round(value * 10) / 10;

function ImageControls({
  selected,
  disabled,
  onReplace,
}: {
  selected: ImageObject;
  disabled: boolean;
  onReplace: (updated: EditObject, key: string | null) => void;
}) {
  const id = selected.id;
  const crops: Array<{ label: string; index: 0 | 1 | 2 | 3; opposite: 0 | 1 | 2 | 3 }> = [
    { label: "Crop left (%)", index: 0, opposite: 2 },
    { label: "Crop top (%)", index: 1, opposite: 3 },
    { label: "Crop right (%)", index: 2, opposite: 0 },
    { label: "Crop bottom (%)", index: 3, opposite: 1 },
  ];
  const cropped = selected.crop.some((value) => value > 0);

  function turn(delta: number) {
    onReplace({ ...selected, rotation: normalizeAngle(selected.rotation + delta) }, null);
  }

  return (
    <>
      <div>
        <label htmlFor="image-rotation" className="block text-sm font-medium">
          Rotation: {Math.round(selected.rotation)}°
        </label>
        <input
          id="image-rotation"
          type="range"
          min={-180}
          max={180}
          step={1}
          value={Math.round(selected.rotation)}
          disabled={disabled}
          onChange={(event) => onReplace({ ...selected, rotation: normalizeAngle(Number(event.target.value)) }, `rotation:${id}`)}
          className="mt-1.5 w-full accent-[var(--accent)]"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={disabled} onClick={() => turn(-90)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            90° left
          </button>
          <button type="button" disabled={disabled} onClick={() => turn(90)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <RotateCw className="h-4 w-4" aria-hidden />
            90° right
          </button>
          <button type="button" disabled={disabled || selected.rotation === 0} onClick={() => onReplace({ ...selected, rotation: 0 }, null)} className={buttonStyles({ variant: "ghost", size: "sm" })}>
            Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <NumberField
          key={`w-${id}-${round1(selected.w)}`}
          id="image-width"
          label="Width (pt)"
          value={round1(selected.w)}
          min={MIN_IMAGE_SIZE}
          max={MAX_IMAGE_SIZE}
          step={1}
          disabled={disabled}
          onValid={(w) => onReplace(setImageSize(selected, { w }), `size:${id}`)}
        />
        <NumberField
          key={`h-${id}-${round1(selected.h)}`}
          id="image-height"
          label="Height (pt)"
          value={round1(selected.h)}
          min={MIN_IMAGE_SIZE}
          max={MAX_IMAGE_SIZE}
          step={1}
          disabled={disabled}
          onValid={(h) => onReplace(setImageSize(selected, { h }), `size:${id}`)}
        />
      </div>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={selected.keepRatio}
          disabled={disabled}
          onChange={(event) => onReplace({ ...selected, keepRatio: event.target.checked }, null)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Keep proportions
      </label>

      <div>
        <p className="text-sm font-medium">Crop</p>
        <div className="mt-1.5 grid grid-cols-2 gap-3">
          {crops.map(({ label, index, opposite }) => (
            <NumberField
              key={`${index}-${id}-${selected.crop[index]}`}
              id={`image-crop-${index}`}
              label={label}
              value={Math.round(selected.crop[index] * 100)}
              min={0}
              max={Math.round((MAX_CROP_SUM - selected.crop[opposite]) * 100)}
              step={1}
              disabled={disabled}
              onValid={(percent) => {
                const next = [...selected.crop] as Crop;
                next[index] = Math.min(percent / 100, MAX_CROP_SUM - selected.crop[opposite]);
                onReplace(setCrop(selected, next), `crop:${id}`);
              }}
            />
          ))}
        </div>
        <button
          type="button"
          disabled={disabled || !cropped}
          onClick={() => onReplace(setCrop(selected, [0, 0, 0, 0]), null)}
          className={cn(buttonStyles({ variant: "ghost", size: "sm" }), "mt-2")}
        >
          Reset crop
        </button>
        <p className="mt-1.5 text-xs text-muted">Cropping hides part of the picture without changing your original file.</p>
      </div>

      <p className="text-xs text-muted">
        Drag the round corner handles to resize and the top handle to rotate. Hold Shift while resizing to switch proportions on or off,
        or while rotating to snap to 15°.
      </p>
    </>
  );
}

function RedactionControls() {
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Redaction</p>
      <p className="text-xs text-muted">
        This area will be painted solid black, and what is under it removed from the saved file. It can&apos;t be moved: delete it and
        draw it again. Nothing is removed until you save.
      </p>
    </div>
  );
}

function RedactionToolPanel({
  snap,
  disabled,
  onSnap,
}: {
  snap: boolean;
  disabled: boolean;
  onSnap: (snap: boolean) => void;
}) {
  return (
    <div className="space-y-3">
      <p>
        Drag over what must be hidden. It is shown as solid black here, and is only removed from the file when you save.
      </p>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={snap}
          disabled={disabled}
          onChange={(event) => onSnap(event.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
        />
        <span>
          Snap to lines of text
          <span className="block text-xs">
            Covers the full height of each line you touch. Turn it off to black out exactly the box you drag. On turned pages and scans it
            always covers the box you drag.
          </span>
        </span>
      </label>
      <ul className="list-disc space-y-1 pl-5 text-xs">
        <li>Saving removes the covered text from the file and paints each area black.</li>
        <li>
          At most {MAX_REDACT_PAGES} pages and {MAX_REDACT_RECTS} areas per save.
        </li>
        <li>Look through the saved file before you share it.</li>
      </ul>
    </div>
  );
}

interface Props {
  tool: Tool;
  selected: EditObject | null;
  selectedCount: number;
  drawStyle: DrawStyle;
  onDrawStyle: (patch: Partial<DrawStyle>) => void;
  textBoxCount: number;
  drawingCount: number;
  imageCount: number;
  annotationCount: number;
  redactionCount: number;
  markColors: Record<MarkupKind, string>;
  onMarkColor: (kind: MarkupKind, color: string) => void;
  redactSnap: boolean;
  onRedactSnap: (snap: boolean) => void;
  pageCount: number;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
  onReplace: (updated: EditObject, key: string | null) => void;
  onDuplicate: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
}

export function PropertiesPanel({
  tool,
  selected,
  selectedCount,
  drawStyle,
  onDrawStyle,
  textBoxCount,
  drawingCount,
  imageCount,
  annotationCount,
  redactionCount,
  markColors,
  onMarkColor,
  redactSnap,
  onRedactSnap,
  pageCount,
  disabled,
  onChange,
  onReplace,
  onDuplicate,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onDelete,
}: Props) {
  const drawing = TOOL_NAMES[tool];
  const total = textBoxCount + drawingCount + imageCount + annotationCount + redactionCount;

  return (
    <aside
      aria-label="Properties"
      className="max-h-72 w-full shrink-0 overflow-y-auto border-t border-border bg-surface p-4 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0"
    >
      <h2 className="text-sm font-semibold">Properties</h2>

      {selectedCount > 1 ? (
        <div className="mt-3 space-y-4">
          <div>
            <p className="text-sm font-medium">{selectedCount} objects selected</p>
            <p className="mt-1 text-xs text-muted">
              Drag any selected object to move them together. Shift-click to add or remove objects, or drag on empty canvas to select an area.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onDuplicate} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              <Copy className="h-4 w-4" aria-hidden />
              Duplicate
            </button>
            <button type="button" onClick={onBringToFront} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              <ArrowUpToLine className="h-4 w-4" aria-hidden />
              Front
            </button>
            <button type="button" onClick={onSendToBack} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              <ArrowDownToLine className="h-4 w-4" aria-hidden />
              Back
            </button>
            <button type="button" onClick={onToggleLock} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              <Lock className="h-4 w-4" aria-hidden />
              Lock / Unlock
            </button>
          </div>

          <button type="button" onClick={onDelete} disabled={disabled} className={cn(buttonStyles({ variant: "secondary", size: "sm" }), "w-full")}>
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete selected
          </button>
        </div>
      ) : selected ? (
        <div className="mt-3 space-y-4">
          {selected.locked && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex-1">
                <p className="font-medium">This object is locked</p>
                <p className="mt-0.5 opacity-90">Unlock it to move, edit or delete it.</p>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange({ locked: false }, null)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/20 px-2 py-1 text-xs font-medium hover:bg-amber-500/30 disabled:opacity-50"
              >
                <Unlock className="h-3 w-3" aria-hidden />
                Unlock
              </button>
            </div>
          )}

          {selected.type === "text" ? (
            <TextControls selected={selected} disabled={disabled || Boolean(selected.locked)} onChange={onChange} />
          ) : selected.type === "replaceText" ? (
            <ReplaceTextControls selected={selected} disabled={disabled || Boolean(selected.locked)} onChange={onChange} />
          ) : selected.type === "redact" ? (
            <RedactionControls />
          ) : selected.type === "markup" || selected.type === "note" ? (
            <AnnotationControls selected={selected} disabled={disabled || Boolean(selected.locked)} onChange={onChange} />
          ) : selected.type === "image" ? (
            <ImageControls key={selected.id} selected={selected} disabled={disabled || Boolean(selected.locked)} onReplace={onReplace} />
          ) : (
            <ShapeControls selected={selected} drawStyle={drawStyle} disabled={disabled || Boolean(selected.locked)} onChange={onChange} />
          )}

          <p className="text-xs text-muted">Page {selected.page}</p>

          <button
            type="button"
            onClick={onDelete}
            disabled={disabled || Boolean(selected.locked)}
            className={buttonStyles({ variant: "secondary", size: "sm" })}
          >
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
          {tool === "edittext" && (
            <p>
              Click a line of the PDF&apos;s own text. It will be replaced with your new wording when you save. The original
              line is removed, not just covered.
            </p>
          )}
          {isMarkupTool(tool) && <MarkupToolPanel tool={tool} markColors={markColors} disabled={disabled} onMarkColor={onMarkColor} />}
          {tool === "redact" && <RedactionToolPanel snap={redactSnap} disabled={disabled} onSnap={onRedactSnap} />}
          {tool === "note" && <p>Click on a page where you want a sticky note, then type the comment in the panel.</p>}
          {tool === "place" && <p>Click on a page where you want the image or signature. Press Escape to cancel.</p>}
          {tool === "eraser" && <p>Click a mark you added to remove it, or hold the button and sweep across several. This only removes things you added.</p>}
          {tool === "select" && (
            <p>
              Click something to change it. Drag it to move it, and drag the round handles to resize it (and to rotate an image). Drag on
              empty canvas to select multiple objects, or Shift-click to add or remove objects.
            </p>
          )}
          <p>
            {total === 0
              ? "Nothing added yet."
              : `${describeCounts({ text: textBoxCount, drawings: drawingCount, images: imageCount, annotations: annotationCount, redactions: redactionCount })} on ${pageCount} page${pageCount === 1 ? "" : "s"}.`}
          </p>
        </div>
      )}

      <p className="mt-6 border-t border-border pt-3 text-xs text-muted">
        Everything you add sits on top of the page, with text above drawings and images. Existing text can be replaced with the Edit
        existing text tool. Images that are already in the PDF can&apos;t be edited here.
      </p>
    </aside>
  );
}