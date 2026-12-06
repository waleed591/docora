import { describe, expect, it } from "vitest";
import { buildLines, findInItems, type TextItem } from "./search-redact";

const a: TextItem = { str: "Name:", x: 10, y: 10, w: 30, h: 10 };
const b: TextItem = { str: "Alice", x: 45, y: 10, w: 30, h: 10 };
const c: TextItem = { str: "Smith", x: 80, y: 10.5, w: 30, h: 10 };
const d: TextItem = { str: "alice@example.com", x: 10, y: 30, w: 90, h: 10 };
const e: TextItem = { str: "Alicesmith", x: 10, y: 50, w: 50, h: 10 };
const items = [c, e, a, d, b];

const text = (value: string, options: { matchCase?: boolean; wholeWord?: boolean } = {}) =>
  ({ mode: "text", text: value, matchCase: false, wholeWord: false, ...options }) as const;

describe("buildLines", () => {
  it("puts the pieces in reading order whatever order they arrive in", () => {
    expect(buildLines(items).map((line) => line.text)).toEqual(["Name: Alice Smith", "alice@example.com", "Alicesmith"]);
  });
});

describe("findInItems", () => {
  it("finds every occurrence, ignoring case, and covers the whole piece it falls in", () => {
    const found = findInItems(items, text("alice"));
    expect(found.map((match) => match.rect)).toEqual([
      [45, 10, 75, 20],
      [10, 30, 100, 40],
      [10, 50, 60, 60],
    ]);
  });

  it("can require whole words", () => {
    const found = findInItems(items, text("alice", { wholeWord: true }));
    expect(found.map((match) => match.text)).toEqual(["Alice", "alice"]);
  });

  it("can match case", () => {
    const found = findInItems(items, text("alice", { matchCase: true }));
    expect(found.map((match) => match.rect)).toEqual([[10, 30, 100, 40]]);
  });

  it("finds a phrase that runs across pieces and covers all of them", () => {
    expect(findInItems(items, text("Alice Smith")).map((match) => match.rect)).toEqual([[45, 10, 110, 20.5]]);
  });

  it("finds email addresses", () => {
    expect(findInItems(items, { mode: "preset", preset: "email" }).map((match) => match.text)).toEqual(["alice@example.com"]);
  });

  it("finds long numbers with spaces in them", () => {
    const pieces: TextItem[] = [{ str: "Acct 1234 5678 9012", x: 10, y: 10, w: 100, h: 10 }];
    const found = findInItems(pieces, { mode: "preset", preset: "number" });
    expect(found).toEqual([{ rect: [10, 10, 110, 20], text: "1234 5678 9012" }]);
  });

  it("treats what you type as plain text, not a pattern", () => {
    expect(findInItems([{ str: "abc", x: 0, y: 0, w: 10, h: 10 }], text("a.c"))).toEqual([]);
    expect(findInItems([{ str: "a.c", x: 0, y: 0, w: 10, h: 10 }], text("a.c"))).toHaveLength(1);
  });

  it("finds nothing for an empty search", () => {
    expect(findInItems(items, text(""))).toEqual([]);
    expect(findInItems(items, text("   "))).toEqual([]);
  });

  it("reports one area when the same piece matches twice", () => {
    expect(findInItems([{ str: "foo foo", x: 0, y: 0, w: 40, h: 10 }], text("foo"))).toHaveLength(1);
  });

  it("stops at the limit", () => {
    expect(findInItems(items, text("alice"), 2)).toHaveLength(2);
  });
});