import type { EditorFont } from "@/lib/editor/fonts";
import { buildLines, type TextItem } from "@/lib/editor/search-redact";
import { BASELINE_RATIO, clampSize } from "@/lib/editor/text-rules";
import type { BoxObject, Rect4, TextObject } from "@/lib/editor/types";
import { newTextObject } from "@/lib/editor/objects";

/** A line of text that is already in the PDF, in points from the top-left of the page as displayed. */
export interface EditableLine {
  text: string;
  rect: Rect4;
  baseline: number;
  size: number;
  font: EditorFont;
}

const PAD_X = 1; // the cover reaches this far beyond the line's ends
const PAD_Y = 0.5;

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

/**
 * A box in the page's colour over the line, and a text box above it holding the same words, placed so its baseline
 * sits where the original's did. The original text stays in the file under the cover.
 */
export function makeLineEdit(
  coverId: string,
  textId: string,
  page: number,
  line: EditableLine,
  background: string,
): { cover: BoxObject; text: TextObject } {
  const [x0, y0, x1, y1] = line.rect;
  const cover: BoxObject = {
    id: coverId,
    type: "rect",
    page,
    x: x0 - PAD_X,
    y: y0 - PAD_Y,
    w: x1 - x0 + PAD_X * 2,
    h: y1 - y0 + PAD_Y * 2,
    color: background,
    width: 0.5,
    fill: background,
  };
  const text = newTextObject(textId, page, x0, line.baseline - BASELINE_RATIO * line.size, {
    text: line.text,
    size: line.size,
    font: line.font,
    coverId,
  });
  return { cover, text };
}