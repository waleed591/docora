import { API_URL } from "@/lib/api";

/** Asks the server to draw a preview and returns it as an image. */
export async function fetchPreviewImage(path: string, payload: unknown, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "The preview couldn't be created.");
  }
  return response.blob();
}