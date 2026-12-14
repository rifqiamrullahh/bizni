"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { useTenant } from "@/features/tenants/tenant-context";

/**
 * Tabs shared by the two catalogue routes. Both stay reachable from the
 * single "Produk & Stok" menu entry without merging pages yet.
 */
const TABS = [
  { href: "/products", label: "Produk", permission: "products.view" },
  { href: "/inventory", label: "Stok", permission: "inventory.view" },
] as const;

export function CatalogNav() {
  const pathname = usePathname();
  const tenant = useTenant();
  const tabs = TABS.filter((tab) => tenant.can(tab.permission));
  if (tabs.length < 2) return null;

  return (
    <nav aria-label="Produk dan stok" className="mb-4 inline-flex gap-1 rounded-lg bg-secondary p-1">
      {tabs.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
