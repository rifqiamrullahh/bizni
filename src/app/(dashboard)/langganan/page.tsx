import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requirePageContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/states";
import { manualBillingConfig } from "@/features/billing/payment-request.server";
import { subscriptionRemainingLabel, subscriptionStatusLabel, summarizeSubscription } from "@/features/billing/subscription";
import { LanggananView, type PaymentItem, type PlanOption } from "@/features/billing/components/langganan-view";
import { appliedFromRaw, firstQueryError } from "@/features/billing/page-state";

export const metadata: Metadata = { title: "Langganan" };

interface PlanEmbed {
  code?: string;
  name?: string;
  description?: string | null;
}

function planFromEmbed(value: unknown): PlanEmbed | null {
  const row = Array.isArray(value) ? value[0] : value;
  return row && typeof row === "object" ? (row as PlanEmbed) : null;
}

export default async function LanggananPage() {
  const ctx = await requirePageContext("settings.manage");
  const supabase = await createSupabaseServerClient();

  const [subscriptionResult, plansResult, paymentsResult, settingsResult] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("status, current_period_end, plans(code, name, description, price_monthly, price_yearly, max_branches, max_users, max_products)")
      .eq("tenant_id", ctx.tenantId)
      .maybeSingle(),
    supabase
      .from("plans")
      .select("code, name, description, price_monthly, price_yearly, max_branches, max_users, max_products")
      .eq("is_active", true)
      .gt("price_monthly", 0)
      .order("price_monthly"),
    supabase
      .from("subscription_payments")
      .select("id, provider_reference, amount, status, period_months, created_at, paid_at, raw_payload, plans(name)")
      .eq("tenant_id", ctx.tenantId)
      .eq("provider", "manual")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("store_settings").select("timezone").eq("tenant_id", ctx.tenantId).maybeSingle(),
  ]);

  // A failed query is NOT the same as "no data". Never show an empty state
  // ("Belum ada paket") when the database/RLS/network call actually failed.
  const fatalError = firstQueryError([subscriptionResult.error, plansResult.error, paymentsResult.error]);
  if (fatalError) {
    return (
      <div>
        <PageHeader title="Langganan" description="Status paket, masa berlaku, dan cara memperpanjang." />
        <EmptyState
          icon={AlertTriangle}
          title="Gagal memuat data langganan"
          description={`Data tidak dapat diambil dari server: ${fatalError}. Ini bukan berarti data langganan kosong.`}
          action={
            <Button asChild variant="outline">
              <a href="/langganan">Coba lagi</a>
            </Button>
          }
        />
      </div>
    );
  }

  const subRow = subscriptionResult.data;
  const planRows = plansResult.data;
  const paymentRows = paymentsResult.data;
  const timezone = settingsResult.data?.timezone ?? "Asia/Jakarta";
  const plans: PlanOption[] = (planRows ?? []).map((plan) => ({
    code: plan.code,
    name: plan.name,
    description: plan.description,
    priceMonthly: plan.price_monthly,
    priceYearly: plan.price_yearly,
    maxBranches: plan.max_branches,
    maxUsers: plan.max_users,
    maxProducts: plan.max_products,
  }));

  const plan = planFromEmbed(subRow?.plans);
  const info = subRow?.current_period_end
    ? summarizeSubscription({
        status: subRow.status,
        periodEnd: subRow.current_period_end,
        planCode: plan?.code,
        planName: plan?.name,
      })
    : null;

  const history: PaymentItem[] = (paymentRows ?? []).map((row) => ({
    id: row.id,
    code: row.provider_reference,
    amount: row.amount,
    months: row.period_months,
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    planName: planFromEmbed(row.plans)?.name ?? null,
    applied: appliedFromRaw(row.raw_payload),
  }));
  const pending = history.find((item) => item.status === "pending") ?? null;
  const manual = manualBillingConfig();
  return (
    <div>
      <PageHeader title="Langganan" description="Status paket, masa berlaku, dan cara memperpanjang." />
      <LanggananView
        tenantName={ctx.tenantName}
        timezone={timezone}
        subscription={
          info
            ? {
                status: info.status,
                statusLabel: subscriptionStatusLabel(info),
                planCode: info.planCode,
                planName: info.planName,
                periodEnd: info.periodEnd,
                remainingLabel: subscriptionRemainingLabel(info),
                daysLeft: info.daysLeft,
                isActive: info.isActive,
              }
            : null
        }
        plans={plans}
        pendingRequest={pending}
        history={history.filter((item) => item.status !== "pending")}
        manual={manual}
      />
    </div>
  );
}
