import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { TenantProvider } from "@/features/tenants/tenant-context";
import { toClientContext } from "@/features/tenants/to-client-context";
import { PosScreen } from "@/features/pos/components/pos-screen";

export const metadata: Metadata = { title: "Kasir" };
export const dynamic = "force-dynamic";

export default async function PosPage() {
  const ctx = await requirePageContext("pos.access");
  return (
    <TenantProvider value={toClientContext(ctx)}>
      <PosScreen />
    </TenantProvider>
  );
}
