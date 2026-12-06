import { describe, expect, it } from "vitest";
import {
  DEFAULT_NUMBERS,
  DEFAULT_WATERMARK,
  NO_STAMPS,
  cleanWatermarkText,
  describeStamps,
  hasStamps,
  toStampRequest,
  watermarkProblem,
} from "./stamps";

describe("cleanWatermarkText", () => {
  it("collapses whitespace and line breaks", () => {
    expect(cleanWatermarkText("  DRAFT \n copy ")).toBe("DRAFT copy");
  });
});

describe("watermarkProblem", () => {
  it("accepts ordinary text up to 60 characters", () => {
    expect(watermarkProblem(DEFAULT_WATERMARK)).toBeNull();
    expect(watermarkProblem({ ...DEFAULT_WATERMARK, text: "x".repeat(60) })).toBeNull();
  });

  it("refuses empty, too long and unsupported text", () => {
    expect(watermarkProblem({ ...DEFAULT_WATERMARK, text: "   " })).not.toBeNull();
    expect(watermarkProblem({ ...DEFAULT_WATERMARK, text: "x".repeat(61) })).not.toBeNull();
    expect(watermarkProblem({ ...DEFAULT_WATERMARK, text: "\u673a\u5bc6" })).not.toBeNull();
  });
});

describe("toStampRequest", () => {
  it("sends nothing when no stamps are on", () => {
    expect(toStampRequest(NO_STAMPS)).toEqual({});
  });

  it("tidies the values sent to the server", () => {
    const request = toStampRequest({
      watermark: { ...DEFAULT_WATERMARK, text: "  Top  secret ", opacity: 5 },
      numbers: { ...DEFAULT_NUMBERS, start: 0, skipFirst: true },
    });
    expect(request).toEqual({
      watermark: { text: "Top secret", layout: "diagonal", size: "medium", color: "grey", opacity: 10 },
      page_numbers: { position: "bottom-center", format: "number", start: 1, skip_first: true },
    });
  });

  it("leaves out a watermark that can't be saved but keeps the page numbers", () => {
    const request = toStampRequest({ watermark: { ...DEFAULT_WATERMARK, text: "" }, numbers: DEFAULT_NUMBERS });
    expect(request.watermark).toBeUndefined();
    expect(request.page_numbers).toBeDefined();
  });
});

describe("hasStamps and describeStamps", () => {
  it("report what will be added", () => {
    expect(hasStamps(NO_STAMPS)).toBe(false);
    expect(hasStamps({ watermark: { ...DEFAULT_WATERMARK, text: "" }, numbers: null })).toBe(false);
    expect(describeStamps({ watermark: DEFAULT_WATERMARK, numbers: DEFAULT_NUMBERS })).toBe('a watermark ("DRAFT") and page numbers');
    expect(describeStamps({ watermark: null, numbers: DEFAULT_NUMBERS })).toBe("page numbers");
  });
});