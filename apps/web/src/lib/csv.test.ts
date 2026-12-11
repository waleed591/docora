import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("joins fields with commas and rows with line breaks", () => {
    expect(toCsv([["a", "b"], ["c", "d"]])).toBe("a,b\r\nc,d");
    expect(toCsv([])).toBe("");
  });

  it("quotes fields with commas, quotes or line breaks, and doubles inner quotes", () => {
    expect(toCsv([["a,b", 'say "hi"', "two\nlines"]])).toBe('"a,b","say ""hi""","two\nlines"');
  });

  it("neutralises fields a spreadsheet would run as a formula", () => {
    expect(toCsv([["=1+1", "+5", "-2", "@SUM(A1)"]])).toBe("'=1+1,'+5,'-2,'@SUM(A1)");
  });

  it("leaves ordinary text alone", () => {
    expect(toCsv([["Total", "$1,100.00"]])).toBe('Total,"$1,100.00"');
  });
});