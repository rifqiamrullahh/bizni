import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { HttpError } from "@/lib/utils/http";
import type { TenantContext } from "@/lib/auth/context";
import { manualPaymentAmount, normalizeWhatsAppNumber, paymentCode, type ManualTransferConfig } from "./manual-payment";
import type { ManualPaymentRequestData } from "./schemas";

export interface ManualPaymentRequestResult {
  code: string;
  amount: number;
  months: number;
  planCode: string;
  planName: string;
  status: string;
  createdAt: string;
  /** True when an identical pending request already existed. */
  duplicate: boolean;
}

interface PendingPaymentRow {
  provider_reference: string;
  plan_id: string;
  amount: number;
  period_months: number;
  created_at: string;
  plans: { code?: string; name?: string } | { code?: string; name?: string }[] | null;
}

function planFromEmbed(value: PendingPaymentRow["plans"]): { code?: string; name?: string } | null {
  const row = Array.isArray(value) ? value[0] : value;
  return row ?? null;
}

interface LoadedPlan {
  id: string;
  code: string;
  name: string;
  price_monthly: number;
}

/**
 * Maps an existing pending request to the API response.
 *
 * Only a request for the same plan, duration and amount is treated as a
 * retry of the same intent; anything else is a conflict the owner must
 * resolve (cancel/finish the open request first).
 */
function pendingResponse(
  pending: PendingPaymentRow,
  plan: LoadedPlan,
  amount: number,
  months: number,
): ManualPaymentRequestResult {
  const sameRequest = pending.plan_id === plan.id && pending.period_months === months && pending.amount === amount;
  if (!sameRequest) {
    throw new HttpError(
      409,
      "pending_conflict",
      "Masih ada permintaan pembayaran lain yang belum diverifikasi. Selesaikan atau tunggu permintaan tersebut sebelum membuat yang baru.",
    );
  }
  const pendingPlan = planFromEmbed(pending.plans);
  return {
    code: pending.provider_reference,
    amount: pending.amount,
    months: pending.period_months,
    planCode: pendingPlan?.code ?? plan.code,
    planName: pendingPlan?.name ?? plan.name,
    status: "pending",
    createdAt: pending.created_at,
    duplicate: true,
  };
}

/**
 * Creates a *pending* manual payment request. Nothing is activated here: the
 * subscription only moves forward after an operator verifies the bank transfer
 * with `scripts/billing.mjs`.
 *
 * The row carries the full 8-field provenance snapshot that
 * `public.verify_manual_payment` requires (total_amount, price_monthly, months,
 * plan_id, plan_code, billing_cycle, source, requested_by).
 *
 * Uses the service-role client because `subscription_payments` deliberately has
 * no INSERT policy for browser sessions; the caller's `settings.manage`
 * permission and tenant id are verified by the route handler.
 */
export async function createManualPaymentRequest(ctx: TenantContext, input: ManualPaymentRequestData): Promise<ManualPaymentRequestResult> {
  const admin = createSupabaseAdminClient();

  const { data: subscription, error: subError } = await admin
    .from("subscriptions")
    .select("id, status, current_period_end")
    .eq("tenant_id", ctx.tenantId)
    .maybeSingle();
  if (subError) throw subError;
  if (!subscription) throw new HttpError(409, "no_subscription", "Data langganan belum tersedia. Hubungi admin.");

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("id, code, name, price_monthly, is_active")
    .eq("code", input.planCode)
    .eq("is_active", true)
    .maybeSingle();
  if (planError) throw planError;
  if (!plan) throw new HttpError(400, "invalid_plan", "Paket tidak tersedia");
  if (plan.price_monthly <= 0) throw new HttpError(400, "invalid_plan", "Paket ini tidak memerlukan pembayaran manual");

  const amount = manualPaymentAmount(plan.price_monthly, input.months);

  const loadPending = async () => {
    const { data, error } = await admin
      .from("subscription_payments")
      .select("provider_reference, plan_id, amount, period_months, created_at, plans(code, name)")
      .eq("tenant_id", ctx.tenantId)
      .eq("provider", "manual")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return (data as PendingPaymentRow | null) ?? null;
  };

  // One open request at a time keeps the transfer instructions unambiguous.
  const existing = await loadPending();
  if (existing) return pendingResponse(existing, plan, amount, input.months);

  const rawPayload = {
    source: "langganan",
    requested_by: ctx.user.id,
    plan_id: plan.id,
    plan_code: plan.code,
    price_monthly: plan.price_monthly,
    total_amount: amount,
    months: input.months,
    billing_cycle: "monthly",
    note: input.note ?? null,
  };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const reference = paymentCode();
    const { data: inserted, error } = await admin
      .from("subscription_payments")
      .insert({
        tenant_id: ctx.tenantId,
        subscription_id: subscription.id,
        plan_id: plan.id,
        provider: "manual",
        provider_reference: reference,
        amount,
        status: "pending",
        period_months: input.months,
        raw_payload: rawPayload,
      })
      .select("provider_reference, amount, period_months, created_at")
      .single();
    if (!error && inserted) {
      return {
        code: inserted.provider_reference,
        amount: inserted.amount,
        months: inserted.period_months,
        planCode: plan.code,
        planName: plan.name,
        status: "pending",
        createdAt: inserted.created_at,
        duplicate: false,
      };
    }
    if (error?.code !== "23505") throw error;

    // 23505 can mean two things: the generated code collided, or another
    // request created a pending row for this tenant between our read and
    // insert (partial unique index). Re-read to tell them apart.
    const raced = await loadPending();
    if (raced) return pendingResponse(raced, plan, amount, input.months);
  }
  throw new HttpError(500, "code_generation_failed", "Gagal membuat kode pembayaran, coba lagi");
}

export type ManualBillingConfig = ManualTransferConfig;

/** Bank details for manual transfer, read from environment variables only. */
export function manualBillingConfig(): ManualBillingConfig {
  const env = serverEnv();
  const bankName = env.MANUAL_BANK_NAME?.trim() || null;
  const accountNumber = env.MANUAL_BANK_ACCOUNT?.trim() || null;
  const accountHolder = env.MANUAL_ACCOUNT_HOLDER?.trim() || null;
  return {
    configured: Boolean(bankName && accountNumber && accountHolder),
    bankName,
    accountNumber,
    accountHolder,
    whatsapp: normalizeWhatsAppNumber(publicEnv.NEXT_PUBLIC_SUPPORT_WHATSAPP),
  };
}
