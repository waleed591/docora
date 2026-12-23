import type { EditorFont } from "@/lib/editor/fonts";
import { buildLines, type TextItem } from "@/lib/editor/search-redact";
import { clampSize } from "@/lib/editor/text-rules";
import type { Rect4, ReplaceTextObject } from "@/lib/editor/types";

export interface EditableLine {
  text: string;
  rect: Rect4;
  baseline: number;
  size: number;
  font: EditorFont;
}

export function toEditableLines(items: readonly TextItem[]): EditableLine[] {
  return buildLines(items).map((line) => {
    const first = line.spans[0].item;
    const rect: Rect4 = [
      Math.min(...line.spans.map((span) => span.item.x)),
      Math.min(...line.spans.map((span) => span.item.y)),
      Math.max(...line.spans.map((span) => span.item.x + span.item.w)),
      Math.max(...line.spans.map((span) => span.item.y + span.item.h)),
    ];
    return {
      text: line.text.trim(),
      rect,
      baseline: first.baseline ?? first.y + first.h * 0.8,
      size: clampSize(first.size ?? first.h * 0.8),
      font: first.font ?? "helvetica",
    };
  });
}

export function makeLineEdit(
  id: string,
  page: number,
  line: EditableLine,
): ReplaceTextObject {
  return {
    id,
    type: "replaceText",
    page,
    rect: [line.rect[0], line.rect[1], line.rect[2], line.rect[3]],
    text: line.text,
    size: line.size,
    color: "#000000",
    font: line.font,
    bold: false,
    italic: false,
    underline: false,
    align: "left",
  };
}