import { fontStack, type EditorFont } from "@/lib/editor/fonts";
import { BASELINE_RATIO, LINE_HEIGHT } from "@/lib/editor/text-rules";

const cache = new Map<EditorFont, number>();

/**
 * Browsers place the baseline of a line differently from font to font. This measures the font actually in use
 * and returns how far (as a multiple of the font size) to move text so its baseline lands where the saved PDF
 * puts it. Without it, text could sit a point or two higher or lower than what gets saved.
 */
export function measureBaselineShift(font: EditorFont = "helvetica"): number {
  const known = cache.get(font);
  if (known !== undefined) return known;
  let shift = 0;
  try {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      context.font = `100px ${fontStack(font)}`;
      const metrics = context.measureText("Hxg");
      const ascent = metrics.fontBoundingBoxAscent;
      const descent = metrics.fontBoundingBoxDescent;
      if (typeof ascent === "number" && typeof descent === "number" && ascent + descent > 0) {
        const a = ascent / 100;
        const d = descent / 100;
        shift = BASELINE_RATIO - ((LINE_HEIGHT - (a + d)) / 2 + a);
      }
    }
  } catch {
    shift = 0;
  }
  cache.set(font, shift);
  return shift;
}