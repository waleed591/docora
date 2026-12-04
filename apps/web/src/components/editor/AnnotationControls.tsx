"use client";

import { MARKUP_PALETTE, MAX_COMMENT_LENGTH, NOTE_PALETTE } from "@/lib/editor/markup";
import type { ObjectPatch } from "@/lib/editor/objects";
import type { MarkupKind, MarkupObject, NoteObject } from "@/lib/editor/types";
import { cn } from "@/lib/cn";

const LABELS: Record<MarkupKind, string> = { highlight: "Highlight", underline: "Underline", strikeout: "Strikethrough" };

function Swatches({
  colors,
  value,
  disabled,
  label,
  onPick,
}: {
  colors: readonly string[];
  value: string;
  disabled: boolean;
  label: string;
  onPick: (color: string) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            disabled={disabled}
            aria-label={`Use colour ${color}`}
            aria-pressed={value.toLowerCase() === color}
            onClick={() => onPick(color)}
            className={cn("h-7 w-7 rounded-full border-2 disabled:opacity-60", value.toLowerCase() === color ? "border-accent" : "border-border")}
            style={{ backgroundColor: color }}
          />
        ))}
        <input
          type="color"
          aria-label="Choose another colour"
          value={value}
          disabled={disabled}
          onChange={(event) => onPick(event.target.value)}
          className="h-8 w-9 cursor-pointer rounded-md border border-border bg-background p-0.5 disabled:opacity-60"
        />
      </div>
    </div>
  );
}

/** The panel for a selected highlight, underline, strikethrough or note. */
export function AnnotationControls({
  selected,
  disabled,
  onChange,
}: {
  selected: MarkupObject | NoteObject;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
}) {
  if (selected.type === "note") {
    return (
      <>
        <div>
          <label htmlFor="editor-text-input" className="block text-sm font-medium">
            Comment
          </label>
          <textarea
            id="editor-text-input"
            value={selected.text}
            rows={5}
            maxLength={MAX_COMMENT_LENGTH}
            disabled={disabled}
            onChange={(event) => onChange({ text: event.target.value }, `comment:${selected.id}`)}
            className="mt-1.5 w-full rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
          />
          {selected.text.trim() === "" && <p className="mt-1.5 text-xs text-muted">A note with nothing written in it isn&apos;t saved.</p>}
        </div>
        <Swatches colors={NOTE_PALETTE} value={selected.color} disabled={disabled} label="Note colour" onPick={(color) => onChange({ color }, `color:${selected.id}`)} />
        <p className="text-xs text-muted">Drag the note to move it. It is saved as a sticky note that other PDF viewers show too.</p>
      </>
    );
  }
  return (
    <>
      <p className="text-sm font-medium">{LABELS[selected.kind]}</p>
      <Swatches colors={MARKUP_PALETTE[selected.kind]} value={selected.color} disabled={disabled} label="Colour" onPick={(color) => onChange({ color }, `color:${selected.id}`)} />
      <div>
        <label htmlFor="editor-comment-input" className="block text-sm font-medium">
          Comment (optional)
        </label>
        <textarea
          id="editor-comment-input"
          value={selected.comment}
          rows={3}
          maxLength={MAX_COMMENT_LENGTH}
          disabled={disabled}
          onChange={(event) => onChange({ comment: event.target.value }, `comment:${selected.id}`)}
          className="mt-1.5 w-full rounded-lg border border-border bg-background p-3 text-sm disabled:opacity-60"
        />
      </div>
      <p className="text-xs text-muted">Saved as a real PDF annotation. To move it, delete it and mark again.</p>
    </>
  );
}

/** What the panel shows while a markup tool is chosen and nothing is selected. */
export function MarkupToolPanel({
  tool,
  markColors,
  disabled,
  onMarkColor,
}: {
  tool: MarkupKind;
  markColors: Record<MarkupKind, string>;
  disabled: boolean;
  onMarkColor: (kind: MarkupKind, color: string) => void;
}) {
  return (
    <div className="space-y-4">
      <p>
        Drag over text to {tool === "highlight" ? "highlight" : tool === "underline" ? "underline" : "strike through"} it. The markup follows the lines of
        text inside your box. Over anything that isn&apos;t text, it marks exactly the box you drag. On a turned page it always marks the box you drag.
      </p>
      <Swatches colors={MARKUP_PALETTE[tool]} value={markColors[tool]} disabled={disabled} label="Colour" onPick={(color) => onMarkColor(tool, color)} />
    </div>
  );
}