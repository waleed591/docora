/** Joins the text of several pages into one block, each page under its own heading. Pages not yet loaded are skipped. */
export function joinPageTexts(texts: Readonly<Record<number, string>>, count: number): string {
  const parts: string[] = [];
  for (let page = 1; page <= count; page += 1) {
    const text = texts[page];
    if (text === undefined) continue;
    parts.push(`--- Page ${page} ---\n${text.trim()}`);
  }
  return parts.join("\n\n");
}