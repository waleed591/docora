export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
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

function toApiError(body: unknown, fallback: string): ApiError {
  const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
  if (err?.message) return new ApiError(err.code ?? "error", err.message);
  return new ApiError("error", fallback);
}

/** Upload with real progress (fraction 0 to 1). Abort through the signal. */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<UploadedFile> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/uploads`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as UploadedFile);
      else reject(toApiError(xhr.response, "The upload failed. Please try again."));
    };
    xhr.onerror = () => reject(new ApiError("network_error", NETWORK_MESSAGE));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });

    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError("network_error", NETWORK_MESSAGE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(body, "Something went wrong. Please try again.");
  return body as T;
}

export function startMerge(fileIds: string[]): Promise<JobInfo> {
  return request<JobInfo>("/api/tools/merge-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_ids: fileIds }),
  });
}

export function getJob(jobId: string): Promise<JobInfo> {
  return request<JobInfo>(`/api/jobs/${jobId}`);
}
export function startSplit(fileId: string, mode: "ranges" | "each", ranges: string): Promise<JobInfo> {
  return request<JobInfo>("/api/tools/split-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, mode, ranges: mode === "ranges" ? ranges : null }),
  });
}
export type CompressLevel = "low" | "recommended" | "strong";

export function startCompress(fileId: string, level: CompressLevel): Promise<JobInfo> {
  return request<JobInfo>("/api/tools/compress-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, level }),
  });
}