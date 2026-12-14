/**
 * Operator client for manual subscription billing.
 *
 * Since B3.3 every write happens inside PostgreSQL through the
 * `public.verify_manual_payment` RPC. This module never issues an
 * INSERT/UPDATE itself: it only reads rows for display and forwards the
 * operator's decision to the RPC, which locks the subscription row, applies
 * the period atomically and records the audit markers.
 *
 * Kept separate from the CLI so it can be unit-tested without a real
 * Supabase project.
 */

/** Adds calendar months in UTC, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonthsUtc(iso, months) {
  const base = new Date(iso);
  if (Number.isNaN(base.getTime())) throw new RangeError("Tanggal tidak valid");
  const day = base.getUTCDate();
  const shifted = new Date(base);
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted.toISOString();
}

/**
 * New period end. Renewal starts from whichever is later: the current period
 * end (so unused days are not lost) or now (so an expired subscription starts
 * fresh today).
 */
export function nextPeriodEnd(currentEnd, months, now = new Date()) {
  const parsed = currentEnd ? new Date(currentEnd).getTime() : Number.NaN;
  const baseMs = Number.isNaN(parsed) ? now.getTime() : Math.max(parsed, now.getTime());
  return addMonthsUtc(new Date(baseMs).toISOString(), months);
}

/** Kept for callers/tests that still merge markers locally (read-only use). */
export function mergeAppliedRaw(raw, appliedAt, appliedEnd) {
  return { ...(raw ?? {}), applied_at: appliedAt, applied_period_end: appliedEnd };
}

export function isInactiveTenantStatus(status) {
  return status === "canceled" || status === "suspended";
}

/**
 * A payment counts as applied only when `applied_at` and
 * `applied_period_end` are both present. The RPC is the authority; this is a
 * display/filter helper for `list` and `reconcile`.
 */
export function isPaymentApplied(raw) {
  const at = raw?.applied_at;
  const end = raw?.applied_period_end;
  return typeof at === "string" && at.length > 0 && typeof end === "string" && end.length > 0;
}

function errorCode(error) {
  return typeof error === "object" && error !== null && typeof error.code === "string" ? error.code : null;
}

/** Error codes the operator can resolve (reactivate / fix the request). */
const ACTIONABLE_CODES = new Set(["P0004", "P0001", "22023"]);

/**
 * Creates the operator with an injected client.
 *
 * The client must expose `from(table).select(...)` (reads) and
 * `rpc("verify_manual_payment", args)`. Any table write is a bug and is
 * covered by tests.
 */
export function createBillingOperator({ client, operator }) {
  if (!operator) throw new Error("Operator wajib diisi");

  async function readSubscription(tenantId) {
    const { data, error } = await client
      .from("subscriptions")
      .select("id, status, current_period_end, current_period_start, plan_id, cancel_at")
      .eq("tenant_id", tenantId)
      .single();
    if (error) throw error;
    if (!data) throw new Error(`Langganan tenant ${tenantId} tidak ditemukan`);
    return data;
  }

  async function loadPayment(id) {
    const { data, error } = await client
      .from("subscription_payments")
      .select(
        "id, tenant_id, plan_id, amount, status, provider, provider_reference, period_months, paid_at, created_at, raw_payload, tenants(name), plans(name, code)",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function callVerify(paymentId, force) {
    const { data, error } = await client.rpc("verify_manual_payment", {
      p_payment_id: paymentId,
      p_operator: operator,
      p_force: force === true,
    });
    if (error) throw error;
    return data ?? null;
  }

  function rpcKind(status) {
    if (status === "applied") return "applied";
    if (status === "recovered") return "recovered";
    if (status === "already_applied") return "already_applied";
    throw new Error(`Status RPC tidak dikenal: ${String(status)}`);
  }

  /**
   * Verifies one manual payment through the RPC.
   *
   * Result kinds: not_found | wrong_provider | already_applied | applied |
   * recovered | inactive_tenant | invalid_snapshot. Transport/database errors
   * that the operator cannot fix are re-thrown.
   */
  async function markPaid(id, { force = false } = {}) {
    const payment = await loadPayment(id);
    if (!payment) return { kind: "not_found" };
    if (payment.provider !== "manual") return { kind: "wrong_provider", payment };

    let result;
    try {
      result = await callVerify(id, force);
    } catch (error) {
      const code = errorCode(error);
      if (code === "P0004") {
        return {
          kind: "inactive_tenant",
          payment,
          subscription: await readSubscription(payment.tenant_id),
        };
      }
      if (ACTIONABLE_CODES.has(code)) {
        return { kind: "invalid_snapshot", payment, message: error.message };
      }
      throw error;
    }

    const fresh = (await loadPayment(id)) ?? payment;
    return {
      kind: rpcKind(result?.status),
      payment: fresh,
      finalEnd: result?.final_end ?? null,
      forced: Boolean(result?.forced),
      recoveredCount: Number(result?.recovered_payment_count ?? 0),
    };
  }

  /**
   * Applies every paid manual request whose extension never completed.
   * Idempotent: the RPC only writes `applied_at` and the period is applied
   * with max(), so repeated runs never add time twice.
   */
  async function reconcile({ force = false } = {}) {
    const { data, error } = await client
      .from("subscription_payments")
      .select(
        "id, tenant_id, plan_id, amount, status, provider, provider_reference, period_months, paid_at, created_at, raw_payload, tenants(name), plans(name, code)",
      )
      .eq("provider", "manual")
      .eq("status", "paid")
      .order("paid_at", { ascending: true });
    if (error) throw error;

    const pendingApply = (data ?? []).filter((row) => !isPaymentApplied(row.raw_payload));
    const applied = [];
    const skipped = [];

    for (const payment of pendingApply) {
      if (payment.raw_payload?.source !== "langganan") {
        skipped.push({ payment, reason: "legacy" });
        continue;
      }

      const result = await markPaid(payment.id, { force });

      if (result.kind === "applied" || result.kind === "recovered") {
        applied.push({ payment: result.payment, finalEnd: result.finalEnd, forced: result.forced });
        continue;
      }
      if (result.kind === "already_applied") {
        skipped.push({ payment: result.payment, reason: "already_applied" });
        continue;
      }
      if (result.kind === "inactive_tenant") {
        skipped.push({ payment: result.payment, reason: "inactive_tenant", subscription: result.subscription });
        continue;
      }
      if (result.kind === "invalid_snapshot") {
        skipped.push({ payment: result.payment, reason: "invalid", message: result.message });
        continue;
      }
      throw new Error(`Hasil verifikasi tidak dikenal untuk ${payment.provider_reference}: ${result.kind}`);
    }

    return { applied, skipped };
  }

  return { loadPayment, readSubscription, markPaid, reconcile };
}
