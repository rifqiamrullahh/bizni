import { requirePageContext } from "@/lib/auth/context";
import { AppShell } from "@/components/layout/app-shell";
import { TenantProvider } from "@/features/tenants/tenant-context";
import { toClientContext } from "@/features/tenants/to-client-context";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageContext();
  return (
    <TenantProvider value={toClientContext(ctx)}>
      <AppShell>{children}</AppShell>
    </TenantProvider>
  );
}
