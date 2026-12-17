import { requirePageContext } from "@/lib/auth/context";
import { AppShell } from "@/components/layout/app-shell";
import { TenantProvider } from "@/features/tenants/tenant-context";
import { toClientContext } from "@/features/tenants/to-client-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePageContext();
  const supabase = await createSupabaseServerClient();
  const { data: settings } = await supabase.from("store_settings").select("theme_color").eq("tenant_id", ctx.tenantId).maybeSingle();
  const themeColor = /^#[0-9A-Fa-f]{6}$/.test(settings?.theme_color ?? "") ? settings!.theme_color : "#2563EB";
  return (
    <TenantProvider value={toClientContext(ctx)}>
      <AppShell themeColor={themeColor}>{children}</AppShell>
    </TenantProvider>
  );
}
