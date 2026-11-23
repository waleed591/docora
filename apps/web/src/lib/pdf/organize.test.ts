import { describe, expect, it } from "vitest";
import {
  duplicatePages,
  insertBlankAfter,
  moveBlockBy,
  moveBlockTo,
  moveBlockToPosition,
  reconcileSequence,
  removePages,
  rotatePages,
  type SequencePage,
} from "./sequence";

const pages = (): SequencePage[] =>
  ["a", "b", "c", "d", "e"].map((key) => ({ key, docId: "doc", page: 1, rotation: 0 }));
const keys = (list: readonly SequencePage[]) => list.map((page) => page.key);
const some = (...names: string[]) => new Set(names);

describe("removePages", () => {
  it("removes only the chosen pages", () => {
    expect(keys(removePages(pages(), some("b", "d")))).toEqual(["a", "c", "e"]);
  });
});

describe("rotatePages", () => {
  it("turns the chosen pages and wraps around", () => {
    const turned = rotatePages(pages(), some("b"), 90);
    expect(turned.map((page) => page.rotation)).toEqual([0, 90, 0, 0, 0]);
    expect(rotatePages(turned, some("b"), 270)[1].rotation).toBe(0);
    expect(rotatePages(pages(), some("c"), 270)[2].rotation).toBe(270);
  });

  it("leaves blank pages alone", () => {
    const withBlank = insertBlankAfter(pages(), some(), "a4", "blank");
    expect(rotatePages(withBlank, some("blank"), 90)[5].rotation).toBe(0);
  });
});

describe("duplicatePages", () => {
  it("puts a copy with a new key after each chosen page", () => {
    let counter = 0;
    const result = duplicatePages(pages(), some("b", "d"), () => `copy${(counter += 1)}`);
    expect(keys(result)).toEqual(["a", "b", "copy1", "c", "d", "copy2", "e"]);
  });

  it("keeps the rotation of the page it copies", () => {
    const turned = rotatePages(pages(), some("a"), 90);
    expect(duplicatePages(turned, some("a"), () => "x")[1].rotation).toBe(90);
  });
});

describe("insertBlankAfter", () => {
  it("goes after the last chosen page", () => {
    const result = insertBlankAfter(pages(), some("b", "d"), "a4", "blank1");
    expect(keys(result)).toEqual(["a", "b", "c", "d", "blank1", "e"]);
    expect(result[4]).toMatchObject({ blank: "a4", docId: "", page: 0, rotation: 0 });
  });

  it("goes at the end when nothing is chosen", () => {
    expect(keys(insertBlankAfter(pages(), some(), "match", "blank1")).at(-1)).toBe("blank1");
  });
});

describe("moveBlockTo", () => {
  it("lands after the target when moving down", () => {
    expect(keys(moveBlockTo(pages(), some("b"), "d"))).toEqual(["a", "c", "d", "b", "e"]);
    expect(keys(moveBlockTo(pages(), some("a", "b"), "d"))).toEqual(["c", "d", "a", "b", "e"]);
  });

  it("lands before the target when moving up", () => {
    expect(keys(moveBlockTo(pages(), some("d", "e"), "b"))).toEqual(["a", "d", "e", "b", "c"]);
  });

  it("does nothing when dropped on one of its own pages", () => {
    expect(keys(moveBlockTo(pages(), some("b", "c"), "c"))).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("moveBlockToPosition", () => {
  it("starts the block at the position, clamped to the document", () => {
    expect(keys(moveBlockToPosition(pages(), some("d", "e"), 1))).toEqual(["d", "e", "a", "b", "c"]);
    expect(keys(moveBlockToPosition(pages(), some("d", "e"), 3))).toEqual(["a", "b", "d", "e", "c"]);
    expect(keys(moveBlockToPosition(pages(), some("a"), 99))).toEqual(["b", "c", "d", "e", "a"]);
  });
});

describe("moveBlockBy", () => {
  it("shifts the group and stops at the edges", () => {
    expect(keys(moveBlockBy(pages(), some("b", "c"), -1))).toEqual(["b", "c", "a", "d", "e"]);
    expect(keys(moveBlockBy(pages(), some("b", "c"), 1))).toEqual(["a", "d", "b", "c", "e"]);
    expect(keys(moveBlockBy(pages(), some("a"), -1))).toEqual(["a", "b", "c", "d", "e"]);
    expect(keys(moveBlockBy(pages(), some("d", "e"), 1))).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("reconcileSequence with blank pages", () => {
  it("keeps blank pages when files change", () => {
    const blank: SequencePage = { key: "blank", docId: "", page: 0, rotation: 0, blank: "a4" };
    const state = reconcileSequence({ pages: [blank], known: new Set() }, []);
    expect(keys(state.pages)).toEqual(["blank"]);
  });
});