import { EDITOR_FONT } from "@/lib/editor/text-rules";

let context: CanvasRenderingContext2D | null | undefined;

/** The width of one line of text in points, measured the way the editor draws it (no kerning, like the PDF). */
export function measureLine(text: string, size: number, bold: boolean, italic: boolean): number {
  if (context === undefined) context = document.createElement("canvas").getContext("2d");
  if (!context) return text.length * size * 0.55;
  context.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}100px ${EDITOR_FONT}`;
  context.fontKerning = "none";
  return (context.measureText(text).width / 100) * size;
}