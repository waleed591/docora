import { fontStack, type EditorFont } from "@/lib/editor/fonts";

let context: CanvasRenderingContext2D | null | undefined;

/** The width of one line of text in points, measured the way the editor draws it (no kerning, like the PDF). */
export function measureLine(text: string, size: number, bold: boolean, italic: boolean, font: EditorFont = "helvetica"): number {
  if (context === undefined) context = document.createElement("canvas").getContext("2d");
  if (!context) return text.length * size * 0.55;
  context.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}100px ${fontStack(font)}`;
  context.fontKerning = "none";
  return (context.measureText(text).width / 100) * size;
}