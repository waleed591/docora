import { API_URL } from "@/lib/api";

/** Fetches a finished result as a File, so it can be handed to another tool like a file the person chose. */
export async function fetchResultFile(jobId: string, name: string): Promise<File> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/jobs/${jobId}/file`);
  } catch {
    throw new Error("Your browser or a download manager blocked this. Download the file and add it to the next tool yourself.");
  }
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "The result couldn't be fetched. It may have expired, so run the tool again.");
  }
  return new File([await response.blob()], name || "result");
}