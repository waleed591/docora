const TTL_MS = 30_000;

interface Handoff {
  path: string;
  files: File[];
  expires: number;
}

// Lives only in this browser tab's memory. Nothing is stored or uploaded.
let pending: Handoff | null = null;

export function setHandoff(path: string, files: File[]): void {
  pending = { path, files, expires: Date.now() + TTL_MS };
}

/** Returns the files waiting for this page, once. Files meant for another page, or older than 30 seconds, are ignored. */
export function takeHandoff(path: string): File[] {
  const current = pending;
  if (!current || current.expires < Date.now() || current.path !== path) return [];
  pending = null;
  return current.files;
}