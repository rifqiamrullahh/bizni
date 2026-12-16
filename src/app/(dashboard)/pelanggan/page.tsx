import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/states";
import { CustomerManagement } from "@/features/customers/components/customer-management";
import { requirePageContext } from "@/lib/auth/context";
import { can, canAny } from "@/lib/permissions/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pelanggan" };

export default async function PelangganPage() {
  const ctx = await requirePageContext();
  if (!canAny(ctx.permissions, ["customers.create", "customers.manage"])) redirect("/forbidden");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, whatsapp, email, address, member_number, is_member, total_spent, created_at")
    .eq("tenant_id", ctx.tenantId)
    .is("deleted_at", null)
    .order("name", { ascending: true })
    .limit(2000);
  if (error) throw error;

  return (
    <div className="space-y-6">
      <PageHeader title="Pelanggan" description="Kelola data pelanggan, kontak, dan status member." />
      <CustomerManagement
        tenantId={ctx.tenantId}
        initialCustomers={data ?? []}
        canCreate={can(ctx.permissions, "customers.create") || can(ctx.permissions, "customers.manage")}
      />
    </div>
  );
}
