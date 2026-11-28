import { describe, expect, it } from "vitest";
import { can, canAny, isPermission } from "./permissions";

describe("permissions", () => {
  const cashier = { isOwner: false, codes: new Set(["pos.access", "sales.create"] as const) };
  it("checks explicit permissions", () => {
    expect(can(cashier, "pos.access")).toBe(true);
    expect(can(cashier, "sales.void")).toBe(false);
    expect(canAny(cashier, ["sales.void", "sales.create"])).toBe(true);
  });
  it("owner has everything", () => {
    expect(can({ isOwner: true, codes: new Set() }, "settings.manage")).toBe(true);
  });
  it("denies when no context", () => {
    expect(can(null, "pos.access")).toBe(false);
  });
  it("validates codes", () => {
    expect(isPermission("sales.view")).toBe(true);
    expect(isPermission("sales.hack")).toBe(false);
  });
});
