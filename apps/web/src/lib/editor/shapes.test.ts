import { describe, expect, it } from "vitest";
import type { BoxObject, FreehandObject, LineObject, Point } from "./types";
import {
  arrowGeometry,
  boundsOf,
  clampDelta,
  clampPoint,
  clampStroke,
  constrainEnd,
  handlesOf,
  limitPoints,
  moveHandle,
  normalizeBox,
  simplifyPath,
  translateShape,
} from "./shapes";

const page = { width: 100, height: 200 };
const line: LineObject = { id: "l", type: "line", page: 1, x1: 10, y1: 10, x2: 50, y2: 50, color: "#000000", width: 2 };
const rect: BoxObject = { id: "r", type: "rect", page: 1, x: 10, y: 10, w: 20, h: 20, color: "#000000", width: 2, fill: null };
const pen: FreehandObject = { id: "p", type: "freehand", page: 1, points: [[5, 8], [20, 30], [12, 15]], color: "#000000", width: 2 };

describe("arrowGeometry", () => {
  it("makes a head at the end, matching the server", () => {
    const geometry = arrowGeometry(0, 0, 100, 0, 2);
    expect(geometry?.base).toEqual([92, 0]);
    expect(geometry?.tip).toEqual([100, 0]);
    expect(geometry?.left[0]).toBeCloseTo(92);
    expect(geometry?.left[1]).toBeCloseTo(3.2);
    expect(geometry?.right[1]).toBeCloseTo(-3.2);
    expect(geometry?.hasShaft).toBe(true);
  });

  it("works along a diagonal", () => {
    const geometry = arrowGeometry(0, 0, 30, 40, 1);
    expect(geometry?.base[0]).toBeCloseTo(25.2);
    expect(geometry?.base[1]).toBeCloseTo(33.6);
    expect(geometry?.left[0]).toBeCloseTo(22.64);
    expect(geometry?.left[1]).toBeCloseTo(35.52);
    expect(geometry?.right[0]).toBeCloseTo(27.76);
    expect(geometry?.right[1]).toBeCloseTo(31.68);
  });

  it("never lets the head be longer than the arrow", () => {
    const geometry = arrowGeometry(0, 0, 5, 0, 2);
    expect(geometry?.base).toEqual([0, 0]);
    expect(geometry?.hasShaft).toBe(false);
  });

  it("returns nothing for an arrow with no length", () => {
    expect(arrowGeometry(5, 5, 5, 5, 2)).toBeNull();
  });
});

describe("normalizeBox", () => {
  it("gives the same box whichever way it was dragged", () => {
    expect(normalizeBox(50, 60, 10, 20)).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });
});

describe("constrainEnd", () => {
  it("snaps lines to multiples of 45 degrees and keeps their length", () => {
    const flat = constrainEnd("line", 0, 0, 10, 3);
    expect(flat[0]).toBeCloseTo(Math.hypot(10, 3));
    expect(flat[1]).toBeCloseTo(0);
    const diagonal = constrainEnd("arrow", 0, 0, 10, 12);
    expect(diagonal[0]).toBeCloseTo(diagonal[1]);
  });

  it("makes boxes square in whichever direction they were dragged", () => {
    expect(constrainEnd("rect", 0, 0, 10, 4)).toEqual([10, 10]);
    expect(constrainEnd("ellipse", 0, 0, -6, 3)).toEqual([-6, 6]);
  });
});

describe("simplifyPath", () => {
  it("removes points on a straight run and keeps the corners", () => {
    const path: Point[] = [[0, 0], [5, 0], [10, 0], [10, 10]];
    expect(simplifyPath(path, 0.5)).toEqual([[0, 0], [10, 0], [10, 10]]);
  });

  it("keeps a bend only if it is bigger than the tolerance", () => {
    expect(simplifyPath([[0, 0], [5, 0.4], [10, 0]], 0.5)).toHaveLength(2);
    expect(simplifyPath([[0, 0], [5, 2], [10, 0]], 0.5)).toHaveLength(3);
  });

  it("returns short paths unchanged", () => {
    expect(simplifyPath([[1, 1], [2, 2]], 5)).toEqual([[1, 1], [2, 2]]);
    expect(simplifyPath([], 5)).toEqual([]);
  });
});

describe("limitPoints", () => {
  it("keeps a very busy path within the limit, with both ends intact", () => {
    const zigzag: Point[] = Array.from({ length: 3000 }, (_, index): Point => [index, index % 2 === 0 ? 0 : 10]);
    const result = limitPoints(zigzag, 200, 0.6);
    expect(result.length).toBeLessThanOrEqual(200);
    expect(result[0]).toEqual([0, 0]);
    expect(result[result.length - 1]).toEqual(zigzag[zigzag.length - 1]);
  });
});

describe("boundsOf", () => {
  it("covers lines, boxes and strokes", () => {
    expect(boundsOf(line)).toEqual({ x: 10, y: 10, w: 40, h: 40 });
    expect(boundsOf(rect)).toEqual({ x: 10, y: 10, w: 20, h: 20 });
    expect(boundsOf(pen)).toEqual({ x: 5, y: 8, w: 15, h: 22 });
  });
});

describe("clampDelta", () => {
  it("keeps the bounds on the page", () => {
    expect(clampDelta({ x: 10, y: 10, w: 20, h: 10 }, -50, 500, page)).toEqual({ dx: -10, dy: 180 });
  });

  it("does not move something that is wider than the page", () => {
    expect(clampDelta({ x: 0, y: 0, w: 150, h: 10 }, 30, 5, page)).toEqual({ dx: 0, dy: 5 });
  });
});

describe("translateShape", () => {
  it("moves every kind of shape by the same amount", () => {
    expect(translateShape(line, 5, 6)).toMatchObject({ x1: 15, y1: 16, x2: 55, y2: 56 });
    expect(translateShape(rect, 5, 6)).toMatchObject({ x: 15, y: 16, w: 20, h: 20 });
    expect(translateShape(pen, 5, 6)).toMatchObject({ points: [[10, 14], [25, 36], [17, 21]] });
  });
});

describe("moveHandle", () => {
  it("moves one end of a line and keeps the point on the page", () => {
    expect(moveHandle(line, "end", 70, 80, page)).toMatchObject({ x1: 10, y1: 10, x2: 70, y2: 80 });
    expect(moveHandle(line, "start", -5, 300, page)).toMatchObject({ x1: 0, y1: 200 });
  });

  it("keeps a box's opposite corner fixed and lets it be flipped over", () => {
    expect(moveHandle(rect, "se", 5, 5, page)).toMatchObject({ x: 5, y: 5, w: 5, h: 5 });
    expect(moveHandle(rect, "nw", 50, 50, page)).toMatchObject({ x: 30, y: 30, w: 20, h: 20 });
  });

  it("never lets a box collapse to nothing", () => {
    expect(moveHandle(rect, "se", 10, 10, page)).toMatchObject({ x: 10, y: 10, w: 1, h: 1 });
  });
});

describe("handlesOf", () => {
  it("offers ends, corners, or nothing", () => {
    expect(handlesOf(line).map((handle) => handle.id)).toEqual(["start", "end"]);
    expect(handlesOf(rect).map((handle) => handle.id)).toEqual(["nw", "ne", "sw", "se"]);
    expect(handlesOf(pen)).toEqual([]);
  });
});

describe("clampStroke", () => {
  it("keeps widths in range, in half points", () => {
    expect(clampStroke(0)).toBe(0.5);
    expect(clampStroke(100)).toBe(40);
    expect(clampStroke(2.26)).toBe(2.5);
    expect(clampStroke(Number.NaN)).toBe(2);
  });
});

describe("clampPoint", () => {
  it("keeps a point on the page", () => {
    expect(clampPoint(-5, 500, page)).toEqual([0, 200]);
  });
});