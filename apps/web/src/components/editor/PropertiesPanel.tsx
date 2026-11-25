"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Tool } from "@/components/editor/PageView";
import { buttonStyles } from "@/components/ui/button-styles";
import type { ObjectPatch } from "@/lib/editor/objects";
import { isLatinText, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE, normalizeText } from "@/lib/editor/text-rules";
import type { TextObject } from "@/lib/editor/types";

const SWATCHES = ["#000000", "#d11a2a", "#1a56d1", "#14833b", "#c46a00"];
const field = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm disabled:opacity-60";

interface Props {
  tool: Tool;
  selected: TextObject | null;
  textBoxCount: number;
  pageCount: number;
  disabled: boolean;
  onChange: (patch: ObjectPatch, key: string) => void;
  onDelete: () => void;
}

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

export function PropertiesPanel({ tool, selected, textBoxCount, pageCount, disabled, onChange, onDelete }: Props) {
  return (
    <aside
      aria-label="Properties"
      className="max-h-72 w-full shrink-0 overflow-y-auto border-t border-border bg-surface p-4 lg:max-h-none lg:w-72 lg:border-l lg:border-t-0"
    >
      <h2 className="text-sm font-semibold">Properties</h2>

      {selected ? (
        <div className="mt-3 space-y-4">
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
              <SizeField
                key={selected.id}
                value={selected.size}
                disabled={disabled}
                onValid={(size) => onChange({ size }, `size:${selected.id}`)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="editor-color" className="block text-sm font-medium">
              Colour
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="editor-color"
                type="color"
                value={selected.color}
                disabled={disabled}
                onChange={(event) => onChange({ color: event.target.value }, `color:${selected.id}`)}
                className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-background p-1 disabled:opacity-60"
              />
              {SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  disabled={disabled}
                  aria-label={`Use colour ${swatch}`}
                  onClick={() => onChange({ color: swatch }, `color:${selected.id}`)}
                  className="h-7 w-7 rounded-full border border-border disabled:opacity-60"
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={selected.bold}
              disabled={disabled}
              onChange={(event) => onChange({ bold: event.target.checked }, `bold:${selected.id}`)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Bold
          </label>

          <p className="text-xs text-muted">
            Page {selected.page} · {Math.round(selected.x)} pt from the left, {Math.round(selected.y)} pt from the top
          </p>

          <button type="button" onClick={onDelete} disabled={disabled} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete text box
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3 text-sm text-muted">
          {tool === "text" ? (
            <p>Click anywhere on a page to add a text box there.</p>
          ) : (
            <p>
              Click a text box to change it. Drag it to move it. With a text box selected, the arrow keys nudge it (hold Shift for
              bigger steps) and Delete removes it.
            </p>
          )}
          <p>
            {textBoxCount === 0
              ? "No text boxes yet."
              : `${textBoxCount} text box${textBoxCount === 1 ? "" : "es"} on ${pageCount} page${pageCount === 1 ? "" : "s"}.`}
          </p>
        </div>
      )}

      <p className="mt-6 border-t border-border pt-3 text-xs text-muted">
        Text you add sits on top of the page. Text that is already in the PDF can&apos;t be edited here.
      </p>
    </aside>
  );
}