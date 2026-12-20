import { describe, expect, it } from "vitest";
import { kindOfFile, toolAccepts } from "./tool-inputs";

describe("kindOfFile", () => {
  it("reads the kind from the extension, ignoring case", () => {
    expect(kindOfFile({ name: "Report.PDF", type: "" })).toBe("pdf");
    expect(kindOfFile({ name: "photo.JPeG", type: "" })).toBe("image");
    expect(kindOfFile({ name: "a.docx", type: "" })).toBe("word");
    expect(kindOfFile({ name: "a.xlsx", type: "" })).toBe("excel");
    expect(kindOfFile({ name: "a.pptx", type: "" })).toBe("powerpoint");
  });

  it("falls back to the type when the name has no useful extension", () => {
    expect(kindOfFile({ name: "scan", type: "application/pdf" })).toBe("pdf");
    expect(kindOfFile({ name: "download", type: "image/png" })).toBe("image");
  });

  it("returns null for anything no tool takes", () => {
    expect(kindOfFile({ name: "notes.txt", type: "text/plain" })).toBeNull();
    expect(kindOfFile({ name: "archive.zip", type: "" })).toBeNull();
  });
});

describe("toolAccepts", () => {
  it("matches tools to the kind of file they take, and leaves out tools with their own uploaders", () => {
    expect(toolAccepts("compress-pdf", "pdf")).toBe(true);
    expect(toolAccepts("compress-pdf", "image")).toBe(false);
    expect(toolAccepts("resize-image", "image")).toBe(true);
    expect(toolAccepts("word-to-pdf", "word")).toBe(true);
    expect(toolAccepts("word-to-pdf", "pdf")).toBe(false);
    expect(toolAccepts("unlock-pdf", "pdf")).toBe(false);
    expect(toolAccepts("compare-pdfs", "pdf")).toBe(false);
  });
});