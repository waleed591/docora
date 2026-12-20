// The file the person is working with, held in this tab's memory only. Nothing is stored or uploaded from here.
let current: File | null = null;
let unsaved = false;
const listeners = new Set<() => void>();

export const getWorkFile = () => current;

export function setWorkFile(file: File | null): void {
  if (current === file) return;
  current = file;
  listeners.forEach((listener) => listener());
}

export function subscribeWorkFile(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Set by a tool that holds changes which would be lost by leaving it (the editor). */
export function setUnsavedWork(value: boolean): void {
  unsaved = value;
}

export const hasUnsavedWork = () => unsaved;