import type { Rotation } from "@/lib/pdf/preview-document";

export interface SequencePage {
  key: string;
  docId: string;
  page: number;
  /** Extra clockwise rotation to apply on top of the page's own. */
  rotation: Rotation;
}

export interface SequenceState {
  pages: SequencePage[];
  /** Files already added, so pages that were removed by hand do not come back when the file list changes. */
  known: ReadonlySet<string>;
}

export interface FileSummary {
  id: string;
  pages: number;
}

export const EMPTY_SEQUENCE: SequenceState = { pages: [], known: new Set() };

/**
 * Brings the sequence in line with the current list of uploaded files: a new file adds all its pages at the
 * end, and a file that was removed takes its pages away.
 */
export function reconcileSequence(state: SequenceState, files: readonly FileSummary[]): SequenceState {
  const present = new Set(files.map((file) => file.id));
  const kept = state.pages.filter((page) => present.has(page.docId));
  const known = new Set([...state.known].filter((id) => present.has(id)));

  const added: SequencePage[] = [];
  for (const file of files) {
    if (known.has(file.id)) continue;
    known.add(file.id);
    for (let page = 1; page <= file.pages; page += 1) {
      added.push({ key: `${file.id}:${page}`, docId: file.id, page, rotation: 0 });
    }
  }

  if (added.length === 0 && kept.length === state.pages.length && known.size === state.known.size) return state;
  return { pages: [...kept, ...added], known };
}

/** Moves a page one step (or more) earlier or later. A move off either end changes nothing. */
export function movePage(pages: readonly SequencePage[], key: string, delta: number): SequencePage[] {
  const from = pages.findIndex((page) => page.key === key);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= pages.length) return [...pages];
  const next = [...pages];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Drops a page onto another, taking that page's position. */
export function movePageTo(pages: readonly SequencePage[], fromKey: string, toKey: string): SequencePage[] {
  const from = pages.findIndex((page) => page.key === fromKey);
  const to = pages.findIndex((page) => page.key === toKey);
  if (from < 0 || to < 0 || from === to) return [...pages];
  const next = [...pages];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function rotatePage(pages: readonly SequencePage[], key: string): SequencePage[] {
  return pages.map((page) => (page.key === key ? { ...page, rotation: ((page.rotation + 90) % 360) as Rotation } : page));
}

export function removePage(pages: readonly SequencePage[], key: string): SequencePage[] {
  return pages.filter((page) => page.key !== key);
}