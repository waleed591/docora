import { describe, expect, it } from "vitest";
import { MAX_ASSET_BYTES, checkImageFile } from "./assets";

describe("checkImageFile", () => {
  it("accepts PNG, JPG and WebP, by type or by extension", () => {
    expect(checkImageFile({ name: "a.png", type: "image/png", size: 100 })).toBeNull();
    expect(checkImageFile({ name: "photo.JPG", type: "", size: 100 })).toBeNull();
    expect(checkImageFile({ name: "x.webp", type: "image/webp", size: 100 })).toBeNull();
  });

  it("rejects other kinds of file", () => {
    expect(checkImageFile({ name: "a.gif", type: "image/gif", size: 100 })).not.toBeNull();
    expect(checkImageFile({ name: "notes.txt", type: "", size: 100 })).not.toBeNull();
  });

  it("rejects empty and oversized files", () => {
    expect(checkImageFile({ name: "a.png", type: "image/png", size: 0 })).not.toBeNull();
    expect(checkImageFile({ name: "a.png", type: "image/png", size: MAX_ASSET_BYTES + 1 })).not.toBeNull();
  });
});