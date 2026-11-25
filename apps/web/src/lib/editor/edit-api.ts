import { postJson, type JobInfo } from "@/lib/api";
import type { ExportObject } from "@/lib/editor/objects";

export function startEdit(fileId: string, objects: ExportObject[]): Promise<JobInfo> {
  return postJson("/api/tools/edit-pdf", { file_id: fileId, objects });
}