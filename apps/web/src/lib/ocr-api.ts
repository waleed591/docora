import { postJson, request, type JobInfo } from "@/lib/api";

export interface OcrLanguage {
  code: string;
  name: string;
}

export function getOcrLanguages(): Promise<{ languages: OcrLanguage[] }> {
  return request<{ languages: OcrLanguage[] }>("/api/tools/ocr-languages");
}

export function startOcrPdf(fileId: string, language: string, skipText: boolean): Promise<JobInfo> {
  return postJson("/api/tools/ocr-pdf", { file_id: fileId, language, skip_text: skipText });
}

export function startImageToText(fileId: string, language: string): Promise<JobInfo> {
  return postJson("/api/tools/image-to-text", { file_id: fileId, language });
}