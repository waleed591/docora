import { BASELINE_RATIO, LINE_HEIGHT, UNDERLINE_OFFSET, underlineThickness } from "@/lib/editor/text-rules";
import type { TextAlign } from "@/lib/editor/types";

/** How far a line starts from the left edge of its text box. */
export function alignOffset(align: TextAlign, boxWidth: number, lineWidth: number): number {
  if (align === "center") return (boxWidth - lineWidth) / 2;
  if (align === "right") return boxWidth - lineWidth;
  return 0;
}

export interface UnderlineBar {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where each line's underline goes, in points from the text box's anchor (its x and y). Blank lines have none.
 * The server draws underlines in exactly these places.
 */
export function underlineBars(
  lines: readonly { text: string; width: number }[],
  size: number,
  align: TextAlign,
): UnderlineBar[] {
  const boxWidth = Math.max(0, ...lines.map((line) => line.width));
  const height = underlineThickness(size);
  const bars: UnderlineBar[] = [];
  lines.forEach((line, index) => {
    if (line.text === "") return;
    bars.push({
      left: alignOffset(align, boxWidth, line.width),
      top: BASELINE_RATIO * size + index * LINE_HEIGHT * size + UNDERLINE_OFFSET * size,
      width: line.width,
      height,
    });
  });
  return bars;
}