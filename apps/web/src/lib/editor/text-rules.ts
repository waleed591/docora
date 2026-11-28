// These numbers match the server (app/engines/edit_pdf.py), so what you see is what gets saved.
export const LINE_HEIGHT = 1.2;
export const BASELINE_RATIO = 0.947;
export const UNDERLINE_OFFSET = 0.12;
export const UNDERLINE_THICKNESS = 0.07;
export const MIN_UNDERLINE = 0.5;

export const MIN_SIZE = 4;
export const MAX_SIZE = 200;
export const DEFAULT_SIZE = 18;
export const MAX_TEXT_LENGTH = 5000;

// Arial is metric-compatible with Helvetica, which is what the saved PDF uses.
export const EDITOR_FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif';

// The characters Windows-1252 has beyond the plain ASCII and Latin-1 ranges, which the PDF's built-in fonts can draw.
const WINDOWS_1252_EXTRAS = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019,
  0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

/** Line endings become \n and tabs become four spaces, exactly as the server does. */
export function normalizeText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
}

/** True if every character can be saved. A new line is the only control character allowed. */
export function isLatinText(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const allowed =
      code === 0x0a ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WINDOWS_1252_EXTRAS.has(code);
    if (!allowed) return false;
  }
  return true;
}

export function clampSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SIZE;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(value * 2) / 2));
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

/** Underline thickness in points for a font size. */
export function underlineThickness(size: number): number {
  return Math.max(MIN_UNDERLINE, size * UNDERLINE_THICKNESS);
}