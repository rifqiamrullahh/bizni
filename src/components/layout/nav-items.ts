import { BarChart3, LayoutDashboard, Package, Settings, ShoppingCart, Truck, Users, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/permissions/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Visible when the member holds at least one of these permissions. */
  permissions: readonly Permission[];
  /** Extra path prefixes that should highlight this item. */
  match?: readonly string[];
  /**
   * Route to use when the member holds `fallback.permission` instead of the
   * permission required by `href`, so the menu never links to a page whose
   * guard would reject them.
   */
  fallback?: { href: string; require: Permission };
}

/**
 * Primary navigation. Anything else belongs inside
 * Pengaturan or behind a permission, not in the main menu.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Beranda", icon: LayoutDashboard, permissions: ["dashboard.view"] },
  { href: "/pos", label: "Kasir", icon: ShoppingCart, permissions: ["pos.access"] },
  {
    href: "/products",
    label: "Produk & Stok",
    icon: Package,
    permissions: ["products.view", "inventory.view"],
    match: ["/inventory"],
    fallback: { href: "/inventory", require: "products.view" },
  },
  { href: "/purchases", label: "Pembelian", icon: Truck, permissions: ["purchases.view"] },
  { href: "/laporan", label: "Laporan", icon: BarChart3, permissions: ["reports.view"], match: ["/sales"] },
  { href: "/pelanggan", label: "Pelanggan", icon: Users, permissions: ["customers.create", "customers.manage"] },
  { href: "/settings", label: "Pengaturan", icon: Settings, permissions: ["settings.manage"] },
];

/** Resolves the destination a member should actually open for a nav entry. */
export function resolveNavHref(item: NavItem, has: (permission: Permission) => boolean): string {
  if (item.fallback && !has(item.fallback.require)) return item.fallback.href;
  return item.href;
}
