import { describe, expect, it } from "vitest";
import { canRedo, canUndo, commit, createHistory, mapAll, redo, replace, undo } from "./history";
describe("history", () => {
  it("records a change and clears the redo trail", () => {
    let history = commit(createHistory(1), 2);
    history = undo(history);
    history = commit(history, 3);
    expect(history).toEqual({ past: [1], present: 3, future: [] });
  });

  it("ignores a change to the same value", () => {
    const history = createHistory([1]);
    expect(commit(history, history.present)).toBe(history);
  });

  it("undoes and enables redo", () => {
    const history = undo(commit(createHistory("a"), "b"));
    expect(history.present).toBe("a");
    expect(canRedo(history)).toBe(true);
    expect(canUndo(history)).toBe(false);
  });

  it("redoes what was undone", () => {
    const history = redo(undo(commit(commit(createHistory(1), 2), 3)));
    expect(history.present).toBe(3);
    expect(history.past).toEqual([1, 2]);
  });

  it("does nothing at either end", () => {
    const fresh = createHistory(1);
    expect(undo(fresh)).toBe(fresh);
    expect(redo(fresh)).toBe(fresh);
  });

  it("walks back through several steps", () => {
    let history = createHistory(0);
    for (const value of [1, 2, 3]) history = commit(history, value);
    history = undo(undo(history));
    expect(history.present).toBe(1);
    expect(history.future).toEqual([2, 3]);
  });

  it("keeps only the most recent steps", () => {
    let history = createHistory(0);
    for (let value = 1; value <= 5; value += 1) history = commit(history, value, 3);
    expect(history.past).toEqual([2, 3, 4]);
    expect(history.present).toBe(5);
  });

  it("applies a change to every state", () => {
    let history = createHistory([1]);
    history = commit(history, [1, 2]);
    history = undo(history);
    const changed = mapAll(history, (state) => [...state, 9]);
    expect(changed.past).toEqual([]);
    expect(changed.present).toEqual([1, 9]);
    expect(changed.future).toEqual([[1, 2, 9]]);
  });
});
describe("replace", () => {
  it("changes the present without adding a step", () => {
    const history = replace(commit(createHistory(1), 2), 3);
    expect(history).toEqual({ past: [1], present: 3, future: [] });
  });

  it("undoes the whole edit in one step, and ignores an unchanged value", () => {
    const history = replace(commit(createHistory(1), 2), 3);
    expect(undo(history).present).toBe(1);
    expect(replace(history, 3)).toBe(history);
  });
});