import { API_URL, postJson, type JobInfo, type UploadedFile } from "@/lib/api";

/** Uploads to the Repair tool's own route, which accepts a PDF that normal uploads would refuse as damaged. */
export async function uploadDamagedPdf(file: File): Promise<UploadedFile> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${API_URL}/api/uploads/damaged`, { method: "POST", body: form });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "The file couldn't be uploaded. Please try again.");
  }
  return data as UploadedFile;
}

export function startRepair(fileId: string): Promise<JobInfo> {
  return postJson("/api/tools/repair-pdf", { file_id: fileId });
}