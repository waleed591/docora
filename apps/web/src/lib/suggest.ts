import { TOOLS, type Tool } from "@/lib/site";

export type FileKind = "pdf" | "jpeg" | "png" | "webp" | "docx" | "xlsx" | "pptx";

const EXTENSION_KIND: Record<string, FileKind> = {
  ".pdf": "pdf",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".png": "png",
  ".webp": "webp",
  ".docx": "docx",
  ".xlsx": "xlsx",
  ".pptx": "pptx",
};

// Older Office formats can't be converted yet.
const LEGACY_OFFICE_EXTENSIONS = new Set([".doc", ".xls", ".ppt"]);

const IMAGE_KINDS: FileKind[] = ["jpeg", "png", "webp"];
const OFFICE_KINDS: FileKind[] = ["docx", "xlsx", "pptx"];

// These tools take one file at a time, so they aren't offered when several files are dropped.
const SINGLE_FILE_ONLY = new Set(["image-to-text", "crop-image"]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function kindOf(file: File): FileKind | null {
  return EXTENSION_KIND[extensionOf(file.name)] ?? null;
}

export function isLegacyOffice(file: File): boolean {
  return LEGACY_OFFICE_EXTENSIONS.has(extensionOf(file.name));
}

const SINGLE_PDF = [
  "compress-pdf",
  "split-pdf",
  "pdf-to-jpg",
  "pdf-to-png",
  "rotate-pdf",
  "delete-pages",
  "extract-pages",
  "reorder-pages",
  "organize-pages", "edit-pdf", "flatten-pdf",
  "page-numbers",
  "watermark-pdf",
  "protect-pdf",
  "pdf-metadata",
  "ocr-pdf",
];

const BY_KIND: Record<Exclude<FileKind, "pdf">, string[]> = {
  jpeg: ["jpg-to-pdf", "jpg-to-png", "webp-convert", "compress-image", "resize-image", "crop-image", "image-to-text"],
  png: ["png-to-pdf", "png-to-jpg", "webp-convert", "compress-image", "resize-image", "crop-image", "image-to-text"],
  webp: ["webp-convert", "compress-image", "resize-image", "crop-image", "image-to-text"],
  docx: ["word-to-pdf"],
  xlsx: ["excel-to-pdf"],
  pptx: ["powerpoint-to-pdf"],
};

export interface Suggestion {
  tools: Tool[];
  note: string | null;
}

function liveTools(slugs: string[]): Tool[] {
  return slugs.flatMap((slug) => {
    const tool = TOOLS.find((t) => t.slug === slug && t.status === "live");
    return tool ? [tool] : [];
  });
}

/** Which live tools fit these files. Only tools that can really take the whole selection are offered. */
export function suggestTools(files: File[]): Suggestion {
  const kinds = files.map(kindOf);
  if (kinds.length === 0 || kinds.some((k) => k === null)) return { tools: [], note: null };

  const unique = new Set(kinds as FileKind[]);

  if (unique.size === 1) {
    const kind = [...unique][0];
    if (kind === "pdf") {
      return files.length === 1
        ? { tools: liveTools(SINGLE_PDF), note: null }
        : {
            tools: liveTools(["merge-pdf"]),
            note: "You added several PDFs. Merge them here, or add one PDF at a time to use the other PDF tools.",
          };
    }
    if (OFFICE_KINDS.includes(kind) && files.length > 1) {
      return { tools: [], note: "Office files are converted one at a time. Add a single file to continue." };
    }
    const slugs =
      files.length > 1 ? BY_KIND[kind].filter((slug) => !SINGLE_FILE_ONLY.has(slug)) : BY_KIND[kind];
    return { tools: liveTools(slugs), note: null };
  }

  if ([...unique].every((k) => IMAGE_KINDS.includes(k))) {
    return {
      tools: liveTools(["webp-convert", "compress-image", "resize-image"]),
      note: "These are different image types. These tools accept all of them.",
    };
  }

  return { tools: [], note: "Choose files of one type, such as all PDFs or all images, to see the tools that fit." };
}