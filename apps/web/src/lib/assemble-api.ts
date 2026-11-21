import { postJson, type JobInfo } from "@/lib/api";

export interface AssembleItem {
  file_id: string;
  page: number;
  rotation: 0 | 90 | 180 | 270;
}

export function startAssemble(items: AssembleItem[]): Promise<JobInfo> {
  return postJson("/api/tools/assemble-pdf", { items });
}