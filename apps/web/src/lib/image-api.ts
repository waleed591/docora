import { postJson, type JobInfo } from "@/lib/api";

export type CompressImageLevel = "low" | "recommended" | "strong";
export type ResizeMode = "percent" | "width" | "height" | "exact";

export function startCompressImages(fileIds: string[], level: CompressImageLevel): Promise<JobInfo> {
  return postJson("/api/tools/compress-image", { file_ids: fileIds, level });
}

export interface ResizeOptions {
  mode: ResizeMode;
  percent: number | null;
  width: number | null;
  height: number | null;
}

export function startResizeImages(fileIds: string[], o: ResizeOptions): Promise<JobInfo> {
  return postJson("/api/tools/resize-image", {
    file_ids: fileIds,
    mode: o.mode,
    percent: o.mode === "percent" ? o.percent : null,
    width: o.mode === "width" || o.mode === "exact" ? o.width : null,
    height: o.mode === "height" || o.mode === "exact" ? o.height : null,
  });
}

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function startCropImage(fileId: string, area: CropArea): Promise<JobInfo> {
  return postJson("/api/tools/crop-image", { file_id: fileId, ...area });
}