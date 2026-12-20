/** The three font families the saved PDF can use. They are the standard PDF fonts, so nothing is embedded. */
export type EditorFont = "helvetica" | "times" | "courier";

export const FONT_OPTIONS: ReadonlyArray<{ value: EditorFont; label: string }> = [
  { value: "helvetica", label: "Helvetica (sans-serif)" },
  { value: "times", label: "Times (serif)" },
  { value: "courier", label: "Courier (monospace)" },
];

// Each is metric-compatible with its PDF font, so what you see is what is saved.
const STACKS: Record<EditorFont, string> = {
  helvetica: 'Arial, "Liberation Sans", Helvetica, sans-serif',
  times: '"Times New Roman", "Liberation Serif", Times, serif',
  courier: '"Courier New", "Liberation Mono", Courier, monospace',
};

export function fontStack(font?: EditorFont): string {
  return STACKS[font ?? "helvetica"];
}