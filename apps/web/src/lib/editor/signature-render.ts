import { loadImageElement } from "@/lib/editor/assets";
import { inkBounds, strokesBounds, whiteToTransparent } from "@/lib/editor/signature";
import type { Point } from "@/lib/editor/types";

export const INK_COLORS = ["#111111", "#0b3d91", "#b3121a"];

export interface SignatureFont {
  id: string;
  label: string;
  css: string;
  italic: boolean;
}

// What these look like depends on the fonts installed on your computer. What you place is saved exactly as you see it.
export const SIGNATURE_FONTS: SignatureFont[] = [
  { id: "script", label: "Script", css: '"Segoe Script", "Brush Script MT", "Lucida Handwriting", "Apple Chancery", cursive', italic: false },
  { id: "formal", label: "Formal", css: '"Lucida Calligraphy", "Palatino Linotype", Georgia, serif', italic: true },
  { id: "casual", label: "Casual", css: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive', italic: false },
  { id: "plain", label: "Plain italic", css: 'Georgia, "Times New Roman", serif', italic: true },
];

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The signature couldn't be created."))), "image/png");
  });
}

function newCanvas(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser could not create a drawing surface.");
  return { canvas, context };
}

/** A PNG of the pen strokes, trimmed to the ink, on a transparent background. */
export async function renderStrokes(strokes: readonly Point[][], color: string, lineWidth: number, scale: number): Promise<Blob> {
  const bounds = strokesBounds(strokes, lineWidth * 2);
  if (!bounds) throw new Error("Draw your signature first.");
  const { canvas, context } = newCanvas(bounds.w * scale, bounds.h * scale);
  context.scale(scale, scale);
  context.translate(-bounds.x, -bounds.y);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = lineWidth;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      context.beginPath();
      context.arc(stroke[0][0], stroke[0][1], lineWidth / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    context.beginPath();
    context.moveTo(stroke[0][0], stroke[0][1]);
    for (let index = 1; index < stroke.length; index += 1) context.lineTo(stroke[index][0], stroke[index][1]);
    context.stroke();
  }
  return canvasToBlob(canvas);
}

const TYPED_SIZE = 96;
const TYPED_PAD = 12;

/** Draws typed text into a canvas, sized to fit it. */
export function drawTyped(canvas: HTMLCanvasElement, text: string, font: SignatureFont, color: string): void {
  const spec = `${font.italic ? "italic " : ""}${TYPED_SIZE}px ${font.css}`;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return;
  probe.font = spec;
  const metrics = probe.measureText(text);
  const left = metrics.actualBoundingBoxLeft ?? 0;
  const ascent = metrics.actualBoundingBoxAscent ?? TYPED_SIZE * 0.8;
  const descent = metrics.actualBoundingBoxDescent ?? TYPED_SIZE * 0.3;
  const right = metrics.actualBoundingBoxRight ?? metrics.width;
  canvas.width = Math.max(1, Math.ceil(left + right + TYPED_PAD * 2));
  canvas.height = Math.max(1, Math.ceil(ascent + descent + TYPED_PAD * 2));
  const context = canvas.getContext("2d");
  if (!context) return;
  context.font = spec;
  context.fillStyle = color;
  context.textBaseline = "alphabetic";
  context.fillText(text, TYPED_PAD + left, TYPED_PAD + ascent);
}

export async function renderTyped(text: string, font: SignatureFont, color: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawTyped(canvas, text, font, color);
  return canvasToBlob(canvas);
}

/**
 * An uploaded picture of a signature, made light enough for a PDF. With removeWhite, light pixels become transparent
 * and the picture is trimmed to the ink.
 */
export async function renderUploaded(file: Blob, removeWhite: boolean, threshold: number, maxSide = 1200): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageElement(url);
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const { canvas, context } = newCanvas(width, height);
    context.drawImage(image, 0, 0, width, height);
    if (!removeWhite) return canvasToBlob(canvas);

    const pixels = context.getImageData(0, 0, width, height);
    whiteToTransparent(pixels.data, threshold);
    const bounds = inkBounds(pixels.data, width, height);
    if (!bounds) throw new Error("Nothing was left after removing the white background. Try a higher setting.");
    context.putImageData(pixels, 0, 0);

    const pad = 4;
    const x = Math.max(0, bounds.x - pad);
    const y = Math.max(0, bounds.y - pad);
    const trimmed = newCanvas(Math.min(width - x, bounds.w + pad * 2), Math.min(height - y, bounds.h + pad * 2));
    trimmed.context.drawImage(canvas, x, y, trimmed.canvas.width, trimmed.canvas.height, 0, 0, trimmed.canvas.width, trimmed.canvas.height);
    return canvasToBlob(trimmed.canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}