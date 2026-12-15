import { describe, expect, it } from "vitest";
import type { Permission } from "@/lib/permissions/permissions";
import { NAV_ITEMS, resolveNavHref } from "./nav-items";

const allowAll = () => true;
const allow = (...codes: Permission[]) => (permission: Permission) => codes.includes(permission);

describe("NAV_ITEMS", () => {
  it("keeps the primary menu destinations unique", () => {
    expect(new Set(NAV_ITEMS.map((item) => item.href)).size).toBe(NAV_ITEMS.length);
  });

  it("includes purchasing for members with purchasing visibility", () => {
    const item = NAV_ITEMS.find((entry) => entry.label === "Pembelian")!;
    expect(item.href).toBe("/purchases");
    expect(item.permissions).toContain("purchases.view");
  });

  it("gates every entry behind at least one permission", () => {
    for (const item of NAV_ITEMS) {
      expect(item.permissions.length).toBeGreaterThan(0);
    }
  });

  it("links to products for members who can view the catalogue", () => {
    const item = NAV_ITEMS.find((entry) => entry.label === "Produk & Stok")!;
    expect(resolveNavHref(item, allow("products.view", "inventory.view"))).toBe("/products");
  });

  it("falls back to stock for inventory-only members so the menu never opens a forbidden page", () => {
    const item = NAV_ITEMS.find((entry) => entry.label === "Produk & Stok")!;
    expect(resolveNavHref(item, allow("inventory.view"))).toBe("/inventory");
  });

  it("ignores the fallback when the member holds the primary permission", () => {
    for (const item of NAV_ITEMS) {
      expect(resolveNavHref(item, allowAll)).toBe(item.href);
    }
  });
});
