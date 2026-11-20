import { TOOLS, type Tool } from "@/lib/site";

export type FileKind = "pdf" | "jpeg" | "png" | "webp";

const EXTENSION_KIND: Record<string, FileKind> = {
  ".pdf": "pdf",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".png": "png",
  ".webp": "webp",
};

const OFFICE_EXTENSIONS = new Set([".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function kindOf(file: File): FileKind | null {
  return EXTENSION_KIND[extensionOf(file.name)] ?? null;
}

export function isOffice(file: File): boolean {
  return OFFICE_EXTENSIONS.has(extensionOf(file.name));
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
  "page-numbers",
  "watermark-pdf",
  "protect-pdf",
  "pdf-metadata", "ocr-pdf",
];

const BY_KIND: Record<Exclude<FileKind, "pdf">, string[]> = {
  jpeg: ["jpg-to-pdf", "jpg-to-png", "webp-convert", "image-to-text"],
  png: ["png-to-pdf", "png-to-jpg", "webp-convert", "image-to-text"],
  webp: ["webp-convert", "image-to-text"],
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
    return { tools: liveTools(BY_KIND[kind]), note: null };
  }

  const allImages = [...unique].every((k) => k !== "pdf");
  if (allImages) {
    return {
      tools: liveTools(["webp-convert"]),
      note: "These are different image types. The WebP converter accepts all of them.",
    };
  }

  return { tools: [], note: "Choose files of one type, either all PDFs or all images, to see the tools that fit." };
}