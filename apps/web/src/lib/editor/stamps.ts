import { isLatinText } from "@/lib/editor/text-rules";

// These match the server (app/api/edit_tools.py).
export const MAX_WATERMARK_LENGTH = 60;
export const MIN_OPACITY = 10;
export const MAX_OPACITY = 100;
export const MAX_START = 9999;

export type WatermarkLayout = "diagonal" | "horizontal";
export type WatermarkSize = "small" | "medium" | "large";
export type WatermarkColor = "grey" | "red" | "blue";
export type NumberPosition = "bottom-left" | "bottom-center" | "bottom-right" | "top-left" | "top-center" | "top-right";
export type NumberFormat = "number" | "page_n" | "page_n_of_total" | "n_of_total";

export interface WatermarkSettings {
  text: string;
  layout: WatermarkLayout;
  size: WatermarkSize;
  color: WatermarkColor;
  opacity: number;
}

export interface PageNumberSettings {
  position: NumberPosition;
  format: NumberFormat;
  start: number;
  skipFirst: boolean;
}

/** Stamps added to every page when the file is saved. Null means that stamp is off. */
export interface Stamps {
  watermark: WatermarkSettings | null;
  numbers: PageNumberSettings | null;
}

export const NO_STAMPS: Stamps = { watermark: null, numbers: null };

export const DEFAULT_WATERMARK: WatermarkSettings = { text: "DRAFT", layout: "diagonal", size: "medium", color: "grey", opacity: 30 };
export const DEFAULT_NUMBERS: PageNumberSettings = { position: "bottom-center", format: "number", start: 1, skipFirst: false };

export const LAYOUT_OPTIONS: ReadonlyArray<{ value: WatermarkLayout; label: string }> = [
  { value: "diagonal", label: "Diagonal" },
  { value: "horizontal", label: "Horizontal" },
];
export const SIZE_OPTIONS: ReadonlyArray<{ value: WatermarkSize; label: string }> = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];
export const COLOR_OPTIONS: ReadonlyArray<{ value: WatermarkColor; label: string }> = [
  { value: "grey", label: "Grey" },
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
];
export const POSITION_OPTIONS: ReadonlyArray<{ value: NumberPosition; label: string }> = [
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
];
export const FORMAT_OPTIONS: ReadonlyArray<{ value: NumberFormat; label: string }> = [
  { value: "number", label: "1, 2, 3" },
  { value: "page_n", label: "Page 1" },
  { value: "page_n_of_total", label: "Page 1 of 10" },
  { value: "n_of_total", label: "1 of 10" },
];

/** Whitespace and line breaks are collapsed to single spaces, as the server does. */
export function cleanWatermarkText(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ");
}

/** A message if the watermark can't be saved, or null if it can. */
export function watermarkProblem(settings: WatermarkSettings): string | null {
  const text = cleanWatermarkText(settings.text);
  if (text === "") return "Enter the watermark text.";
  if (text.length > MAX_WATERMARK_LENGTH) return `The watermark can be at most ${MAX_WATERMARK_LENGTH} characters.`;
  if (!isLatinText(text)) return "Only Latin letters, numbers and common symbols can be used in a watermark.";
  return null;
}

export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WATERMARK.opacity;
  return Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, Math.round(value)));
}

export function clampStart(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_START, Math.max(1, Math.round(value)));
}

export interface StampRequest {
  watermark?: { text: string; layout: WatermarkLayout; size: WatermarkSize; color: WatermarkColor; opacity: number };
  page_numbers?: { position: NumberPosition; format: NumberFormat; start: number; skip_first: boolean };
}

/** The fields added to the save request. A watermark that can't be saved is left out. */
export function toStampRequest(stamps: Stamps): StampRequest {
  const request: StampRequest = {};
  if (stamps.watermark && watermarkProblem(stamps.watermark) === null) {
    const { layout, size, color } = stamps.watermark;
    request.watermark = {
      text: cleanWatermarkText(stamps.watermark.text),
      layout,
      size,
      color,
      opacity: clampOpacity(stamps.watermark.opacity),
    };
  }
  if (stamps.numbers) {
    request.page_numbers = {
      position: stamps.numbers.position,
      format: stamps.numbers.format,
      start: clampStart(stamps.numbers.start),
      skip_first: stamps.numbers.skipFirst,
    };
  }
  return request;
}

export function hasStamps(stamps: Stamps): boolean {
  return Object.keys(toStampRequest(stamps)).length > 0;
}

/** For messages: for example a watermark ("DRAFT") and page numbers. */
export function describeStamps(stamps: Stamps): string {
  const request = toStampRequest(stamps);
  const parts: string[] = [];
  if (request.watermark) parts.push(`a watermark ("${request.watermark.text}")`);
  if (request.page_numbers) parts.push("page numbers");
  return parts.join(" and ");
}