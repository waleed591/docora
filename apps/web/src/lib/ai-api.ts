import { csrfToken, refreshAccount } from "@/lib/account-api";
import { API_URL } from "@/lib/api";

export type SummaryLength = "short" | "medium" | "long";
export type ExtractKind = "invoice" | "contract";

export interface AiInfo {
  provider: string;
  label: string;
  /** True when the document's text leaves this server. */
  external: boolean;
}

export interface SummaryResult {
  summary: string;
  provider: string;
  label: string;
  pages_used: number;
  pages_total: number;
  chars_sent: number;
  truncated: boolean;
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface ChatResult {
  answer: string;
  cited_pages: number[];
  provider: string;
  label: string;
  pages_used: number;
  pages_total: number;
  chars_sent: number;
  truncated: boolean;
}

export interface KeyItem {
  text: string;
  page: number;
  context: string;
}

export interface KeyInfo {
  dates: KeyItem[];
  amounts: KeyItem[];
  capped: boolean;
  pages_scanned: number;
  pages_total: number;
  truncated: boolean;
}

export interface ExtractedField {
  key: string;
  label: string;
  value: string | null;
  page: number | null;
}

export interface LineItem {
  description: string | null;
  quantity: string | null;
  unit_price: string | null;
  amount: string | null;
}

export interface ExtractResult {
  kind: ExtractKind;
  fields: ExtractedField[];
  line_items: LineItem[];
  provider: string;
  label: string;
  pages_used: number;
  pages_total: number;
  chars_sent: number;
  truncated: boolean;
}

export interface TranslateResult {
  translation: string;
  target: string;
  target_name: string;
  provider: string;
  label: string;
  first_page: number;
  last_page: number;
  pages_total: number;
  chars_sent: number;
  truncated: boolean;
}

export interface CompareSide {
  text: string;
  pages: number[];
}

export interface CompareChange {
  kind: "changed" | "removed" | "added";
  before: CompareSide | null;
  after: CompareSide | null;
}

export interface CompareResult {
  changes: CompareChange[];
  same_sentences: number;
  removed_sentences: number;
  added_sentences: number;
  similarity: number;
  capped: boolean;
  pages_a: number;
  pages_b: number;
  name_a: string;
  name_b: string;
  truncated: boolean;
  max_pages: number;
}

export const LANGUAGES: ReadonlyArray<{ code: string; name: string }> = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "nl", name: "Dutch" },
  { code: "ar", name: "Arabic" },
  { code: "hi", name: "Hindi" },
  { code: "ur", name: "Urdu" },
  { code: "zh", name: "Chinese (Simplified)" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "ru", name: "Russian" },
  { code: "tr", name: "Turkish" },
];

async function readError(response: Response, fallback: string): Promise<never> {
  const data: unknown = await response.json().catch(() => null);
  const message = (data as { error?: { message?: string } } | null)?.error?.message;
  throw new Error(message ?? fallback);
}

async function post<T>(path: string, body: unknown, fallback: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = csrfToken();
  if (token) headers["X-CSRF-Token"] = token;
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers,
    credentials: "include",
    body: JSON.stringify(body),
  });
  // A rejected session or CSRF token means the page's idea of who is signed in is out of date.
  if (response.status === 401 || response.status === 403) void refreshAccount();
  if (!response.ok) await readError(response, fallback);
  if (token) void refreshAccount(); // keeps the usage counter current
  return (await response.json()) as T;
}

/** Which AI provider is active. The consent notice is written from this. */
export async function getAiInfo(): Promise<AiInfo> {
  const response = await fetch(`${API_URL}/api/tools/ai/info`);
  if (!response.ok) await readError(response, "The AI service isn't available right now.");
  return (await response.json()) as AiInfo;
}

/** consentProvider names the provider the person agreed to, and the server checks it is still the active one. */
export function summarizePdf(fileId: string, length: SummaryLength, consentProvider: string): Promise<SummaryResult> {
  return post(
    "/api/tools/ai/summarize",
    { file_id: fileId, length, consent: true, consent_provider: consentProvider },
    "The summary couldn't be made. Please try again.",
  );
}

export function askPdf(fileId: string, question: string, history: ChatMessage[], consentProvider: string): Promise<ChatResult> {
  return post(
    "/api/tools/ai/chat",
    { file_id: fileId, question, history, consent: true, consent_provider: consentProvider },
    "The question couldn't be answered. Please try again.",
  );
}

export function extractFields(fileId: string, kind: ExtractKind, consentProvider: string): Promise<ExtractResult> {
  return post(
    "/api/tools/ai/extract",
    { file_id: fileId, kind, consent: true, consent_provider: consentProvider },
    "The details couldn't be read. Please try again.",
  );
}

export function translatePdf(
  fileId: string,
  target: string,
  firstPage: number,
  lastPage: number | null,
  consentProvider: string,
): Promise<TranslateResult> {
  return post(
    "/api/tools/ai/translate",
    { file_id: fileId, target, first_page: firstPage, last_page: lastPage, consent: true, consent_provider: consentProvider },
    "The translation couldn't be made. Please try again.",
  );
}

/** Runs on the server with pattern matching. Nothing is sent to any outside service. */
export function extractKeyInfo(fileId: string): Promise<KeyInfo> {
  return post("/api/tools/extract-key-info", { file_id: fileId }, "The dates and amounts couldn't be read. Please try again.");
}

/** Runs on the server and sends nothing anywhere. */
export function comparePdfs(fileIdA: string, fileIdB: string): Promise<CompareResult> {
  return post("/api/tools/compare-pdfs", { file_id_a: fileIdA, file_id_b: fileIdB }, "The documents couldn't be compared. Please try again.");
}