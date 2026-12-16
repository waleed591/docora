import { API_URL, postJson, type JobInfo } from "@/lib/api";

export type PowerPointMode = "pictures" | "text";
export type PowerPointDpi = 100 | 150 | 200;
export type BackgroundMode = "photo" | "solid";

export interface ExtractedTable {
  page: number;
  index: number;
  rows: number;
  columns: number;
  cells: string[][];
}

export interface TablesResult {
  tables: ExtractedTable[];
  capped: boolean;
  first_page: number;
  last_page: number;
  pages_total: number;
  truncated: boolean;
}

export function startPdfToWord(fileId: string): Promise<JobInfo> {
  return postJson("/api/tools/pdf-to-word", { file_id: fileId });
}

export function startPdfToExcel(fileId: string, lookWithoutLines: boolean, convertNumbers: boolean): Promise<JobInfo> {
  return postJson("/api/tools/pdf-to-excel", { file_id: fileId, look_without_lines: lookWithoutLines, convert_numbers: convertNumbers });
}

export function startPdfToPowerPoint(fileId: string, mode: PowerPointMode, dpi: PowerPointDpi): Promise<JobInfo> {
  return postJson("/api/tools/pdf-to-powerpoint", { file_id: fileId, mode, dpi });
}

export function startRemoveBackground(fileId: string, mode: BackgroundMode, tolerance: number): Promise<JobInfo> {
  return postJson("/api/tools/remove-background", { file_id: fileId, mode, tolerance });
}

/** A direct answer, not a job. Runs on the server and sends nothing anywhere. */
export async function extractTables(
  fileId: string,
  firstPage: number,
  lastPage: number | null,
  lookWithoutLines: boolean,
): Promise<TablesResult> {
  const response = await fetch(`${API_URL}/api/tools/extract-tables`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId, first_page: firstPage, last_page: lastPage, look_without_lines: lookWithoutLines }),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "The tables couldn't be read. Please try again.");
  }
  return data as TablesResult;
}