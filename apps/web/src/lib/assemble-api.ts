import { postJson, type JobInfo } from "@/lib/api";
import type { BlankSize } from "@/lib/pdf/sequence";

export type AssembleItem =
  | { file_id: string; page: number; rotation: 0 | 90 | 180 | 270 }
  | { blank: BlankSize; rotation: 0 };

export function startAssemble(items: AssembleItem[]): Promise<JobInfo> {
  return postJson("/api/tools/assemble-pdf", { items });
}

export type PdfPageSize = "image" | "a4" | "letter";
export type PdfOrientation = "auto" | "portrait" | "landscape";
export type PdfMargin = "none" | "small" | "medium" | "large";

export interface ImagesPdfLayout {
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  margin: PdfMargin;
}

export function startImagesToPdfLayout(
  fileIds: string[],
  rotations: number[],
  layout: ImagesPdfLayout,
): Promise<JobInfo> {
  return postJson("/api/tools/images-to-pdf", {
    file_ids: fileIds,
    rotations,
    page_size: layout.pageSize,
    orientation: layout.orientation,
    margin: layout.margin,
  });
}