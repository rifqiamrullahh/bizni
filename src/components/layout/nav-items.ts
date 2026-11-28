import { Boxes, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Users, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/permissions/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
  { href: "/pos", label: "Kasir (POS)", icon: ShoppingCart, permission: "pos.access" },
  { href: "/sales", label: "Penjualan", icon: Receipt, permission: "sales.view" },
  { href: "/products", label: "Produk", icon: Package, permission: "products.view" },
  { href: "/inventory", label: "Stok", icon: Boxes, permission: "inventory.view" },
  { href: "/team", label: "Karyawan", icon: Users, permission: "users.manage" },
  { href: "/settings", label: "Pengaturan", icon: Settings, permission: "settings.manage" },
];
