export interface History<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
}

const DEFAULT_LIMIT = 100;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** Records a new state. Doing something after an undo discards the redo trail. */
export function commit<T>(history: History<T>, next: T, limit = DEFAULT_LIMIT): History<T> {
  if (Object.is(history.present, next)) return history;
  return { past: [...history.past, history.present].slice(-limit), present: next, future: [] };
}

export function undo<T>(history: History<T>): History<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return { past: [...history.past, history.present], present: next, future: rest };
}

export const canUndo = <T,>(history: History<T>) => history.past.length > 0;
export const canRedo = <T,>(history: History<T>) => history.future.length > 0;

/** Applies a change to every state in the history. For changes that are not edits to undo, such as a file arriving. */
export function mapAll<T>(history: History<T>, change: (state: T) => T): History<T> {
  return {
    past: history.past.map(change),
    present: change(history.present),
    future: history.future.map(change),
  };
}
/** Changes the present state without adding a step to undo. Used while typing, so one word is one undo step. */
export function replace<T>(history: History<T>, next: T): History<T> {
  if (Object.is(history.present, next)) return history;
  return { ...history, present: next };
}