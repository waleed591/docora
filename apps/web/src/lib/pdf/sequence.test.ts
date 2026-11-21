import { describe, expect, it } from "vitest";
import {
  EMPTY_SEQUENCE,
  movePage,
  movePageTo,
  reconcileSequence,
  removePage,
  rotatePage,
  type SequencePage,
} from "./sequence";

const keys = (pages: readonly SequencePage[]) => pages.map((page) => page.key);

function sample(): SequencePage[] {
  return reconcileSequence(EMPTY_SEQUENCE, [{ id: "a", pages: 3 }]).pages;
}

describe("reconcileSequence", () => {
  it("adds the pages of new files at the end, in order", () => {
    const state = reconcileSequence(EMPTY_SEQUENCE, [
      { id: "a", pages: 2 },
      { id: "b", pages: 1 },
    ]);
    expect(keys(state.pages)).toEqual(["a:1", "a:2", "b:1"]);
  });

  it("drops the pages of a file that was removed", () => {
    const both = reconcileSequence(EMPTY_SEQUENCE, [
      { id: "a", pages: 2 },
      { id: "b", pages: 1 },
    ]);
    const state = reconcileSequence(both, [{ id: "b", pages: 1 }]);
    expect(keys(state.pages)).toEqual(["b:1"]);
  });

  it("does not bring back pages that were removed by hand", () => {
    let state = reconcileSequence(EMPTY_SEQUENCE, [{ id: "a", pages: 3 }]);
    state = { ...state, pages: removePage(state.pages, "a:2") };
    state = reconcileSequence(state, [
      { id: "a", pages: 3 },
      { id: "b", pages: 1 },
    ]);
    expect(keys(state.pages)).toEqual(["a:1", "a:3", "b:1"]);
  });

  it("returns the same state when nothing changed", () => {
    const state = reconcileSequence(EMPTY_SEQUENCE, [{ id: "a", pages: 2 }]);
    expect(reconcileSequence(state, [{ id: "a", pages: 2 }])).toBe(state);
  });
});

describe("movePage", () => {
  it("moves a page later or earlier", () => {
    expect(keys(movePage(sample(), "a:1", 1))).toEqual(["a:2", "a:1", "a:3"]);
    expect(keys(movePage(sample(), "a:3", -1))).toEqual(["a:1", "a:3", "a:2"]);
  });

  it("changes nothing when the move would leave the list", () => {
    expect(keys(movePage(sample(), "a:1", -1))).toEqual(["a:1", "a:2", "a:3"]);
    expect(keys(movePage(sample(), "a:3", 1))).toEqual(["a:1", "a:2", "a:3"]);
  });
});

describe("movePageTo", () => {
  it("takes the position of the page it is dropped on", () => {
    expect(keys(movePageTo(sample(), "a:1", "a:3"))).toEqual(["a:2", "a:3", "a:1"]);
    expect(keys(movePageTo(sample(), "a:3", "a:1"))).toEqual(["a:3", "a:1", "a:2"]);
    expect(keys(movePageTo(sample(), "a:2", "a:2"))).toEqual(["a:1", "a:2", "a:3"]);
  });
});

describe("rotatePage", () => {
  it("turns a quarter at a time and wraps around", () => {
    let pages = sample();
    const seen: number[] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      pages = rotatePage(pages, "a:2");
      seen.push(pages[1].rotation);
    }
    expect(seen).toEqual([90, 180, 270, 0]);
    expect(pages[0].rotation).toBe(0);
  });
});

describe("removePage", () => {
  it("removes only the chosen page", () => {
    expect(keys(removePage(sample(), "a:2"))).toEqual(["a:1", "a:3"]);
  });
});