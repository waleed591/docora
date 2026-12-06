import { describe, expect, it } from "vitest";
import { passwordProblem } from "./protect";

describe("passwordProblem", () => {
  it("accepts a password of 4 to 128 characters that matches its confirmation", () => {
    expect(passwordProblem("abcd", "abcd")).toBeNull();
    expect(passwordProblem("x".repeat(128), "x".repeat(128))).toBeNull();
    expect(passwordProblem("pass word é", "pass word é")).toBeNull();
  });

  it("refuses passwords that are too short or too long", () => {
    expect(passwordProblem("abc", "abc")).not.toBeNull();
    expect(passwordProblem("x".repeat(129), "x".repeat(129))).not.toBeNull();
  });

  it("refuses blank passwords and control characters", () => {
    expect(passwordProblem("      ", "      ")).not.toBeNull();
    expect(passwordProblem("abc\u0007def", "abc\u0007def")).not.toBeNull();
  });

  it("refuses a confirmation that doesn't match", () => {
    expect(passwordProblem("abcd", "abce")).toBe("The two passwords don't match.");
  });
});