import { BASELINE_RATIO, EDITOR_FONT, LINE_HEIGHT } from "@/lib/editor/text-rules";

let cached: number | null = null;

/**
 * Browsers place the baseline of a line differently from font to font. This measures the font actually in use
 * and returns how far (as a multiple of the font size) to move text so its baseline lands where the saved PDF
 * puts it. Without it, text could sit a point or two higher or lower than what gets saved.
 */
export function measureBaselineShift(): number {
  if (cached !== null) return cached;
  let shift = 0;
  try {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      context.font = `100px ${EDITOR_FONT}`;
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
  cached = shift;
  return shift;
}