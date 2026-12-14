import { describe, expect, it } from "vitest";
import { appliedFromRaw, firstQueryError } from "./page-state";

describe("Langganan page state", () => {
  it("returns null only when every query succeeded", () => {
    expect(firstQueryError([null, undefined, null])).toBeNull();
  });

  it("surfaces a query failure instead of falling through to an empty state", () => {
    expect(firstQueryError([null, { message: "permission denied for table plans" }, null])).toBe("permission denied for table plans");
  });

  it("uses a honest fallback when the error has no message", () => {
    expect(firstQueryError([{}])).toBe("Kesalahan tidak diketahui");
  });

  it("only treats a non-empty applied_at as applied", () => {
    expect(appliedFromRaw({ applied_at: "2026-12-12T00:00:00.000Z" })).toBe(true);
    expect(appliedFromRaw({ applied_period_end: "2027-01-12T00:00:00.000Z" })).toBe(false);
    expect(appliedFromRaw({ applied_at: "" })).toBe(false);
    expect(appliedFromRaw(null)).toBe(false);
  });
});
