import { postJson, type JobInfo } from "@/lib/api";

export type OfficeSource = "word" | "excel" | "powerpoint";

export function startOfficeToPdf(fileId: string, source: OfficeSource): Promise<JobInfo> {
  return postJson("/api/tools/office-to-pdf", { file_id: fileId, source });
}