import { postJson, type JobInfo } from "@/lib/api";

export type FlattenDpi = 150 | 200 | 300;

export function startFlatten(fileId: string, dpi: FlattenDpi): Promise<JobInfo> {
  return postJson("/api/tools/flatten-pdf", { file_id: fileId, dpi });
}