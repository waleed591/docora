import type { Rotation } from "@/lib/pdf/preview-document";

export type BlankSize = "match" | "a4" | "letter";

export interface SequencePage {
  key: string;
  docId: string;
  page: number;
  /** Extra clockwise rotation to apply on top of the page's own. */
  rotation: Rotation;
  /** Set for an inserted blank page, which belongs to no file. */
  blank?: BlankSize;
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
 * end, and a file that was removed takes its pages away. Blank pages are kept.
 */
export function reconcileSequence(state: SequenceState, files: readonly FileSummary[]): SequenceState {
  const present = new Set(files.map((file) => file.id));
  const kept = state.pages.filter((page) => page.blank !== undefined || present.has(page.docId));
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

/* ---------- Operations on several pages at once, used by the Organize tool ---------- */

export function removePages(pages: readonly SequencePage[], keys: ReadonlySet<string>): SequencePage[] {
  return pages.filter((page) => !keys.has(page.key));
}

/** Turns the chosen pages clockwise by a quarter (90), a half (180) or three quarters (270). Blank pages are unchanged. */
export function rotatePages(pages: readonly SequencePage[], keys: ReadonlySet<string>, delta: 90 | 180 | 270): SequencePage[] {
  return pages.map((page) =>
    keys.has(page.key) && page.blank === undefined
      ? { ...page, rotation: ((page.rotation + delta) % 360) as Rotation }
      : page,
  );
}

/** Puts a copy of each chosen page directly after it. */
export function duplicatePages(
  pages: readonly SequencePage[],
  keys: ReadonlySet<string>,
  makeKey: () => string,
): SequencePage[] {
  const result: SequencePage[] = [];
  for (const page of pages) {
    result.push(page);
    if (keys.has(page.key)) result.push({ ...page, key: makeKey() });
  }
  return result;
}

/** Inserts a blank page after the last chosen page, or at the end when nothing is chosen. */
export function insertBlankAfter(
  pages: readonly SequencePage[],
  keys: ReadonlySet<string>,
  size: BlankSize,
  key: string,
): SequencePage[] {
  let last = -1;
  pages.forEach((page, index) => {
    if (keys.has(page.key)) last = index;
  });
  const blank: SequencePage = { key, docId: "", page: 0, rotation: 0, blank: size };
  const at = last < 0 ? pages.length : last + 1;
  return [...pages.slice(0, at), blank, ...pages.slice(at)];
}

/**
 * Moves the chosen pages, keeping their order, to where the target page is. A block moving down lands after the
 * target and a block moving up lands before it. Dropping onto one of the chosen pages changes nothing.
 */
export function moveBlockTo(pages: readonly SequencePage[], keys: ReadonlySet<string>, targetKey: string): SequencePage[] {
  if (keys.has(targetKey)) return [...pages];
  const block = pages.filter((page) => keys.has(page.key));
  const targetIndex = pages.findIndex((page) => page.key === targetKey);
  if (block.length === 0 || targetIndex < 0) return [...pages];

  const firstIndex = pages.findIndex((page) => keys.has(page.key));
  const rest = pages.filter((page) => !keys.has(page.key));
  const restTarget = rest.findIndex((page) => page.key === targetKey);
  const at = firstIndex < targetIndex ? restTarget + 1 : restTarget;
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/** Moves the chosen pages so that the first of them lands at this position (counting from 1). */
export function moveBlockToPosition(pages: readonly SequencePage[], keys: ReadonlySet<string>, position: number): SequencePage[] {
  const block = pages.filter((page) => keys.has(page.key));
  if (block.length === 0) return [...pages];
  const rest = pages.filter((page) => !keys.has(page.key));
  const at = Math.min(Math.max(position - 1, 0), rest.length);
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/** Shifts the chosen pages one place earlier or later as a group. Pages already at the edge stay where they are. */
export function moveBlockBy(pages: readonly SequencePage[], keys: ReadonlySet<string>, delta: -1 | 1): SequencePage[] {
  const next = [...pages];
  if (delta < 0) {
    for (let i = 1; i < next.length; i += 1) {
      if (keys.has(next[i].key) && !keys.has(next[i - 1].key)) [next[i - 1], next[i]] = [next[i], next[i - 1]];
    }
  } else {
    for (let i = next.length - 2; i >= 0; i -= 1) {
      if (keys.has(next[i].key) && !keys.has(next[i + 1].key)) [next[i], next[i + 1]] = [next[i + 1], next[i]];
    }
  }
  return next;
}