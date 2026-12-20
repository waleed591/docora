export type InputKind = "pdf" | "image" | "word" | "excel" | "powerpoint";

const BY_EXTENSION: Record<string, InputKind> = {
  pdf: "pdf",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  docx: "word",
  xlsx: "excel",
  pptx: "powerpoint",
};

const BY_TYPE: Record<string, InputKind> = {
  "application/pdf": "pdf",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
};

/** What kind of file this is, from its name, then its type. Null if no tool takes it. */
export function kindOfFile(file: { name: string; type: string }): InputKind | null {
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  return BY_EXTENSION[extension] ?? BY_TYPE[file.type] ?? null;
}

const PDF_TOOLS = new Set([
  "merge-pdf", "split-pdf", "compress-pdf", "rotate-pdf", "delete-pages", "extract-pages", "reorder-pages",
  "organize-pages", "edit-pdf", "flatten-pdf", "protect-pdf", "watermark-pdf", "page-numbers", "pdf-metadata",
  "pdf-to-word", "pdf-to-excel", "pdf-to-powerpoint", "pdf-to-jpg", "pdf-to-png", "ocr-pdf", "searchable-pdf",
  "extract-tables", "chat-pdf", "summarise-pdf", "extract-invoice", "extract-contract", "translate-pdf", "key-info",
]);

const IMAGE_TOOLS = new Set([
  "jpg-to-pdf", "png-to-pdf", "jpg-to-png", "png-to-jpg", "webp-convert", "compress-image", "resize-image",
  "crop-image", "remove-background", "image-to-text",
]);

const OFFICE_TOOLS: Record<string, InputKind> = {
  "word-to-pdf": "word",
  "excel-to-pdf": "excel",
  "powerpoint-to-pdf": "powerpoint",
};

/**
 * Whether a tool takes this kind of file. Tools with their own uploaders (Compare, Repair, Unlock) are left out on
 * purpose: they can't receive a file from another tool.
 */
export function toolAccepts(slug: string, kind: InputKind): boolean {
  if (PDF_TOOLS.has(slug)) return kind === "pdf";
  if (IMAGE_TOOLS.has(slug)) return kind === "image";
  return OFFICE_TOOLS[slug] === kind;
}