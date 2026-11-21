export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Keep in step with MAX_UPLOAD_MB on the server. The server enforces the real limit.
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export class ApiError extends Error {
  code: string;
  retryAfter: number | null;
  constructor(code: string, message: string, retryAfter: number | null = null) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface UploadedFile {
  id: string;
  name: string;
  size: number;
  kind: string;
  pages: number | null;
}

export interface JobInfo {
  id: string;
  tool: string;
  status: "queued" | "running" | "succeeded" | "failed";
  error_code: string | null;
  error_message: string | null;
  result_name: string | null;
  result_size: number | null;
  download_url: string | null;
}

const NETWORK_MESSAGE = "Couldn't reach the server. Make sure the backend is running.";

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

function toApiError(body: unknown, fallback: string, retryAfter: number | null = null): ApiError {
  const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
  if (err?.message) return new ApiError(err.code ?? "error", err.message, retryAfter);
  return new ApiError("error", fallback, retryAfter);
}

/** Upload with real progress (fraction 0 to 1). Abort through the signal. */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  endpoint = "/api/uploads",
): Promise<UploadedFile> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(
        new ApiError("file_too_large", `This file is larger than the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`),
      );
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${endpoint}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as UploadedFile);
      else {
        const retryAfter = parseRetryAfter(xhr.getResponseHeader("Retry-After"));
        reject(toApiError(xhr.response, "The upload failed. Please try again.", retryAfter));
      }
    };
    xhr.onerror = () => reject(new ApiError("network_error", NETWORK_MESSAGE));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });

    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError("network_error", NETWORK_MESSAGE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw toApiError(
      body,
      "Something went wrong. Please try again.",
      parseRetryAfter(response.headers.get("Retry-After")),
    );
  }
  return body as T;
}

export function postJson(path: string, payload: unknown): Promise<JobInfo> {
  return request<JobInfo>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getJob(jobId: string): Promise<JobInfo> {
  return request<JobInfo>(`/api/jobs/${jobId}`);
}

/* ---------- Phase 2 tools ---------- */

export function startMerge(fileIds: string[]): Promise<JobInfo> {
  return postJson("/api/tools/merge-pdf", { file_ids: fileIds });
}

export function startSplit(fileId: string, mode: "ranges" | "each", ranges: string): Promise<JobInfo> {
  return postJson("/api/tools/split-pdf", { file_id: fileId, mode, ranges: mode === "ranges" ? ranges : null });
}

export type CompressLevel = "low" | "recommended" | "strong";

export function startCompress(fileId: string, level: CompressLevel): Promise<JobInfo> {
  return postJson("/api/tools/compress-pdf", { file_id: fileId, level });
}

export function startPdfToImages(
  fileId: string,
  format: "jpg" | "png",
  dpi: number,
  pages: string,
): Promise<JobInfo> {
  return postJson("/api/tools/pdf-to-images", {
    file_id: fileId,
    format,
    dpi,
    pages: pages.trim() ? pages : null,
  });
}

export function startImagesToPdf(fileIds: string[], pageSize: "image" | "a4"): Promise<JobInfo> {
  return postJson("/api/tools/images-to-pdf", { file_ids: fileIds, page_size: pageSize });
}

export type ImageTarget = "jpeg" | "png" | "webp";

export function startConvertImages(fileIds: string[], target: ImageTarget, quality: number): Promise<JobInfo> {
  return postJson("/api/tools/convert-image", { file_ids: fileIds, target, quality });
}

/* ---------- PDF page and security tools ---------- */

export function startRotate(fileId: string, angle: 90 | 180 | 270, pages: string): Promise<JobInfo> {
  return postJson("/api/tools/rotate-pdf", { file_id: fileId, angle, pages: pages.trim() ? pages : null });
}

export function startDeletePages(fileId: string, pages: string): Promise<JobInfo> {
  return postJson("/api/tools/delete-pages", { file_id: fileId, pages });
}

export function startExtractPages(fileId: string, pages: string): Promise<JobInfo> {
  return postJson("/api/tools/extract-pages", { file_id: fileId, pages });
}

export function startReorder(fileId: string, order: string): Promise<JobInfo> {
  return postJson("/api/tools/reorder-pages", { file_id: fileId, order });
}

export type NumberPosition =
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "top-left"
  | "top-center"
  | "top-right";
export type NumberFormat = "number" | "page_n" | "page_n_of_total" | "n_of_total";

export interface PageNumberOptions {
  position: NumberPosition;
  format: NumberFormat;
  start: number;
  skipFirst: boolean;
}

export function startPageNumbers(fileId: string, o: PageNumberOptions): Promise<JobInfo> {
  return postJson("/api/tools/page-numbers", {
    file_id: fileId,
    position: o.position,
    format: o.format,
    start: o.start,
    skip_first: o.skipFirst,
  });
}

export interface WatermarkOptions {
  text: string;
  layout: "diagonal" | "horizontal";
  size: "small" | "medium" | "large";
  color: "grey" | "red" | "blue";
  opacity: number;
}

export function startWatermark(fileId: string, o: WatermarkOptions): Promise<JobInfo> {
  return postJson("/api/tools/watermark-pdf", { file_id: fileId, ...o });
}

export function startProtect(fileId: string, password: string): Promise<JobInfo> {
  return postJson("/api/tools/protect-pdf", { file_id: fileId, password });
}

export function startUnlock(fileId: string, password: string): Promise<JobInfo> {
  return postJson("/api/tools/unlock-pdf", { file_id: fileId, password });
}

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export function getPdfMetadata(fileId: string): Promise<PdfMetadata> {
  return request<PdfMetadata>(`/api/tools/pdf-metadata/${fileId}`);
}

export function startMetadata(fileId: string, fields: PdfMetadata): Promise<JobInfo> {
  return postJson("/api/tools/pdf-metadata", { file_id: fileId, ...fields });
}