"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Building2, ChevronsUpDown, CreditCard, LogOut, Menu, Store, UserRound, Users, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NativeSelect } from "@/components/ui/input";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { APP_NAME } from "@/lib/branding";
import { cn } from "@/lib/utils/cn";
import { useTenant } from "@/features/tenants/tenant-context";
import { switchBranchAction, switchTenantAction } from "@/features/tenants/actions";
import { SubscriptionBanner } from "@/features/billing/components/subscription-banner";
import { clearLocalData, getLocalDb } from "@/features/sync/db";
import { NAV_ITEMS, resolveNavHref, type NavItem } from "./nav-items";

function isActive(pathname: string, href: string, item: NavItem): boolean {
  const matches = [href, ...(item.match ?? [])];
  return matches.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const tenant = useTenant();
  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.filter((item) => item.permissions.some((permission) => tenant.can(permission))).map((item) => {
        const href = resolveNavHref(item, tenant.can);
        const active = isActive(pathname, href, item);
        return (
          <Link
            key={item.href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              active ? "bg-primary/10 text-primary shadow-sm ring-1 ring-primary/10" : "text-slate-600 hover:bg-white/80 hover:text-primary",
            )}
          >
            <item.icon className="size-4.5" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function MobileBottomNav({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const tenant = useTenant();
  const primaryHrefs = ["/dashboard", "/pos", "/products", "/laporan"];
  const items = NAV_ITEMS.filter(
    (item) => primaryHrefs.includes(item.href) && item.permissions.some((permission) => tenant.can(permission)),
  );

  return (
    <nav
      aria-label="Navigasi utama"
      className="glass-surface fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 px-2 pt-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const href = resolveNavHref(item, tenant.can);
          const active = isActive(pathname, href, item);
          return (
            <Link
              key={item.href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground hover:text-primary",
              )}
            >
              <span className={cn("flex size-8 items-center justify-center rounded-xl", active && "bg-primary/10")}>
                <item.icon className="size-5" aria-hidden />
              </span>
              <span className="max-w-full truncate">{item.href === "/products" ? "Produk" : item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label="Buka menu lainnya"
          className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <span className="flex size-8 items-center justify-center rounded-xl">
            <Menu className="size-5" aria-hidden />
          </span>
          <span>Lainnya</span>
        </button>
      </div>
    </nav>
  );
}

function Brand() {
  const tenant = useTenant();
  return (
    <div className="flex items-center gap-2 px-2 py-1">
      <span className="rounded-xl bg-gradient-to-br from-primary to-blue-400 p-2 text-primary-foreground shadow-lg shadow-blue-500/20">
        <Store className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-tight">{APP_NAME}</p>
        <p className="truncate text-xs text-muted-foreground">{tenant.tenantName}</p>
      </div>
    </div>
  );
}

export function AppShell({ children, themeColor }: { children: React.ReactNode; themeColor: string }) {
  const tenant = useTenant();
  const router = useRouter();
  const online = useOnlineStatus();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pending, start] = useTransition();

  async function signOut(destination = "/login") {
    // Keep unsynced sales so they are not lost; clear cached catalogue/customers.
    await clearLocalData(getLocalDb(), { keepOutbox: true }).catch(() => undefined);
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    const form = document.createElement("form");
    form.method = "POST";
    form.action = `/auth/signout?next=${encodeURIComponent(destination)}`;
    document.body.appendChild(form);
    form.submit();
  }

  return (
    <div className="flex min-h-dvh" style={{ "--primary": themeColor, "--ring": themeColor } as React.CSSProperties}>
      <aside className="glass-surface sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 border-r-0 border-r-white/70 p-4 lg:flex">
        <Brand />
        <NavLinks />
      </aside>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent side="right" className="max-w-72 gap-4 p-3">
          <DialogTitle className="sr-only">Menu</DialogTitle>
          <Brand />
          <NavLinks onNavigate={() => setMobileOpen(false)} />
        </DialogContent>
      </Dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-white/70 bg-white/65 px-3 shadow-sm shadow-slate-900/[0.025] backdrop-blur-2xl sm:px-6">
          {tenant.branches.length > 0 ? (
            <div className="flex items-center gap-2">
              <Building2 className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
              <NativeSelect
                aria-label="Cabang aktif"
                className="h-9 w-40 sm:w-52"
                value={tenant.activeBranchId ?? ""}
                disabled={pending}
                onChange={(e) =>
                  start(async () => {
                    await switchBranchAction(e.target.value);
                    router.refresh();
                  })
                }
              >
                {tenant.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          <div className="ml-auto flex items-center gap-2">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                online ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800",
              )}
              aria-live="polite"
            >
              {online ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
              <span className="hidden sm:inline">{online ? "Online" : "Offline"}</span>
            </span>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2">
                  <span className="flex size-8 items-center justify-center rounded-full bg-secondary">
                    <UserRound className="size-4" aria-hidden />
                  </span>
                  <span className="hidden max-w-32 truncate text-sm md:inline">{tenant.userName}</span>
                  <ChevronsUpDown className="size-3.5 text-muted-foreground" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="truncate">{tenant.isOwner ? tenant.userEmail : tenant.userName}</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href="/profile">
                    <UserRound /> Profil saya
                  </Link>
                </DropdownMenuItem>
                {tenant.can("users.manage") ? (
                  <DropdownMenuItem asChild>
                    <Link href="/team">
                      <Users /> Karyawan
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {tenant.can("settings.manage") ? (
                  <DropdownMenuItem asChild>
                    <Link href="/langganan">
                      <CreditCard /> Langganan
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {tenant.memberships.length > 1 ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Ganti usaha</DropdownMenuLabel>
                    {tenant.memberships.map((m) => (
                      <DropdownMenuItem
                        key={m.tenantId}
                        disabled={m.tenantId === tenant.tenantId}
                        onSelect={() =>
                          start(async () => {
                            await clearLocalData(getLocalDb(), { keepOutbox: true });
                            await switchTenantAction(m.tenantId);
                          })
                        }
                      >
                        <Store /> <span className="truncate">{m.tenantName}</span>
                      </DropdownMenuItem>
                    ))}
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut("/staff-login")}>
                  <Users /> Ganti pengguna
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void signOut("/login")} className="text-destructive">
                  <LogOut /> Keluar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <SubscriptionBanner />
        <main className="flex-1 px-3 pt-5 pb-24 sm:px-6 sm:pt-7 lg:px-8 lg:pb-7">{children}</main>
      </div>
      <MobileBottomNav onMore={() => setMobileOpen(true)} />
    </div>
  );
}
