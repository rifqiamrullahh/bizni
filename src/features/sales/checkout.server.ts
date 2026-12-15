import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertBranchAccess, type TenantContext } from "@/lib/auth/context";
import { can } from "@/lib/permissions/permissions";
import { HttpError, mapDatabaseError } from "@/lib/utils/http";
import type { Json } from "@/types/database";
import { computeCart, effectiveDiscountBp, PricingError, type PricedVariant } from "./pricing";
import { PaymentError, settlePayments } from "./payments";
import type { CheckoutRequest, CheckoutResult } from "./schemas";

/**
 * Authoritative checkout:
 *  1. verify branch access & permissions (caller already authenticated)
 *  2. load prices/settings/customer/payment methods FROM THE DATABASE
 *  3. recompute totals with the shared pricing engine
 *  4. call commit_sale (atomic + idempotent, re-validates everything again)
 */
export async function processCheckout(ctx: TenantContext, req: CheckoutRequest): Promise<CheckoutResult> {
  assertBranchAccess(ctx, req.branchId);
  const admin = createSupabaseAdminClient();
  const tenantId = ctx.tenantId;

  // Fast idempotent path: already committed (e.g. retry after timeout)
  const { data: existing } = await admin
    .from("sales")
    .select("id, branch_id, invoice_number, grand_total, change_amount, due_amount, needs_review, review_reason")
    .eq("tenant_id", tenantId)
    .eq("client_tx_id", req.clientTxId)
    .maybeSingle();
  if (existing && existing.branch_id !== req.branchId) {
    throw new HttpError(409, "idempotency_branch_conflict", "ID transaksi ini sudah digunakan pada cabang lain");
  }
  if (existing) {
    return {
      saleId: existing.id,
      invoiceNumber: existing.invoice_number,
      duplicate: true,
      needsReview: existing.needs_review,
      reviewReason: existing.review_reason,
      grandTotal: existing.grand_total,
      changeAmount: existing.change_amount,
      dueAmount: existing.due_amount,
    };
  }

  const variantIds = [...new Set(req.lines.map((l) => l.variantId))];
  const [settingsRes, variantsRes, branchPricesRes, methodsRes, customerRes] = await Promise.all([
    admin.from("store_settings").select("*").eq("tenant_id", tenantId).single(),
    admin
      .from("product_variants")
      .select("id, sell_price, member_price, wholesale_price, wholesale_min_qty, products!inner(unit_id, units(allow_decimal))")
      .eq("tenant_id", tenantId)
      .in("id", variantIds),
    admin.from("branch_products").select("variant_id, sell_price").eq("tenant_id", tenantId).eq("branch_id", req.branchId).in("variant_id", variantIds),
    admin.from("payment_methods").select("id, type, is_active").eq("tenant_id", tenantId),
    req.customerId
      ? admin.from("customers").select("id, is_member, deleted_at").eq("tenant_id", tenantId).eq("id", req.customerId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [settingsRes, variantsRes, branchPricesRes, methodsRes, customerRes]) {
    if (r.error) throw r.error;
  }
  const settings = settingsRes.data!;
  const customer = customerRes.data;
  if (req.customerId && (!customer || customer.deleted_at)) {
    throw new HttpError(400, "invalid_customer", "Pelanggan tidak ditemukan");
  }

  const branchPrice = new Map((branchPricesRes.data ?? []).map((b) => [b.variant_id, b.sell_price]));
  const variants = new Map<string, PricedVariant>(
    (variantsRes.data ?? []).map((v) => [
      v.id,
      {
        variantId: v.id,
        sellPrice: v.sell_price,
        branchPrice: branchPrice.get(v.id) ?? null,
        memberPrice: v.member_price,
        wholesalePrice: v.wholesale_price,
        wholesaleMinQty: v.wholesale_min_qty,
        allowDecimal: v.products?.units?.allow_decimal ?? false,
      },
    ]),
  );

  const isOffline = req.source === "offline";
  let totals;
  try {
    totals = computeCart(
      {
        lines: req.lines.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          discount: l.discount ?? null,
          // Offline sales already happened: keep the device price, DB flags differences for review.
          overrideUnitPrice: isOffline ? (l.unitPrice ?? null) : null,
        })),
        transactionDiscount: req.transactionDiscount ?? null,
        shippingFee: req.shippingFee,
      },
      variants,
      {
        isMember: customer?.is_member ?? false,
        tax: { enabled: settings.tax_enabled, rateBp: settings.tax_rate_bp, inclusive: settings.tax_inclusive },
      },
    );
  } catch (error) {
    if (error instanceof PricingError || error instanceof RangeError) throw new HttpError(400, "invalid_cart", error.message);
    throw error;
  }

  if (!isOffline && req.expectedGrandTotal != null && req.expectedGrandTotal !== totals.grandTotal) {
    throw new HttpError(409, "price_changed", "Harga atau pengaturan berubah. Total telah diperbarui, periksa kembali.", {
      grandTotal: totals.grandTotal,
    });
  }

  // The discount policy applies to every sale source. A client-provided
  // "offline" flag must never bypass the cashier discount ceiling.
  if (!can(ctx.permissions, "sales.discount") && effectiveDiscountBp(totals) > settings.max_cashier_discount_bp) {
    throw new HttpError(403, "discount_limit", `Diskon melebihi batas kasir (${settings.max_cashier_discount_bp / 100}%)`);
  }

  const methodType = new Map((methodsRes.data ?? []).map((m) => [m.id, m]));
  for (const p of req.payments) {
    const m = methodType.get(p.methodId);
    if (!m || !m.is_active || m.type !== p.type) throw new HttpError(400, "invalid_payment", "Metode pembayaran tidak valid");
  }

  let settlement;
  try {
    settlement = settlePayments(totals.grandTotal, req.payments, {
      allowCredit: settings.allow_credit_sales && can(ctx.permissions, "sales.credit"),
      hasCustomer: Boolean(customer),
    });
  } catch (error) {
    if (error instanceof PaymentError || error instanceof RangeError) throw new HttpError(400, "invalid_payment", error.message);
    throw error;
  }

  const payload = {
    tenant_id: tenantId,
    user_id: ctx.user.id,
    branch_id: req.branchId,
    client_tx_id: req.clientTxId,
    customer_id: customer?.id ?? null,
    source: req.source,
    device_id: req.deviceId ?? null,
    client_created_at: req.clientCreatedAt ?? null,
    note: req.note ?? null,
    price_tier: totals.priceTier,
    items: totals.lines.map((l) => ({
      variant_id: l.variantId,
      quantity: l.quantity,
      unit_price: l.unitPrice,
      price_tier: l.priceTier,
      line_subtotal: l.lineSubtotal,
      discount_amount: l.discountAmount,
      discount_kind: l.discount?.kind ?? null,
      discount_value: l.discount?.value ?? null,
      line_total: l.lineTotal,
    })),
    subtotal: totals.subtotal,
    item_discount_total: totals.itemDiscountTotal,
    transaction_discount: totals.transactionDiscount,
    transaction_discount_input: totals.transactionDiscountInput,
    taxable_amount: totals.taxableAmount,
    tax_rate_bp: totals.taxRateBp,
    tax_inclusive: totals.taxInclusive,
    tax_amount: totals.taxAmount,
    shipping_fee: totals.shippingFee,
    grand_total: totals.grandTotal,
    due_amount: settlement.dueAmount,
    due_date: req.dueDate ?? null,
    change_amount: settlement.changeAmount,
    payments: settlement.payments.map((p) => ({
      payment_method_id: p.methodId,
      type: p.type,
      amount: p.amount,
      tendered: p.tendered,
      reference: p.reference,
    })),
  } satisfies Record<string, Json | undefined>;

  const { data, error } = await admin.rpc("commit_sale", { p: payload });
  if (error) throw mapDatabaseError(error);
  const result = data as { sale_id: string; invoice_number: string; duplicate: boolean; needs_review?: boolean; review_reason?: string | null };

  // A concurrent retry may win the unique idempotency race inside the RPC.
  // Always return the persisted sale values for duplicate responses.
  if (result.duplicate) {
    const { data: committed, error: committedError } = await admin
      .from("sales")
      .select("branch_id, grand_total, change_amount, due_amount, needs_review, review_reason")
      .eq("tenant_id", tenantId)
      .eq("id", result.sale_id)
      .maybeSingle();
    if (committedError) throw committedError;
    if (!committed || committed.branch_id !== req.branchId) {
      throw new HttpError(409, "idempotency_branch_conflict", "ID transaksi ini sudah digunakan pada cabang lain");
    }
    return {
      saleId: result.sale_id,
      invoiceNumber: result.invoice_number,
      duplicate: true,
      needsReview: committed.needs_review,
      reviewReason: committed.review_reason,
      grandTotal: committed.grand_total,
      changeAmount: committed.change_amount,
      dueAmount: committed.due_amount,
    };
  }

  return {
    saleId: result.sale_id,
    invoiceNumber: result.invoice_number,
    duplicate: false,
    needsReview: result.needs_review ?? false,
    reviewReason: result.review_reason ?? null,
    grandTotal: totals.grandTotal,
    changeAmount: settlement.changeAmount,
    dueAmount: settlement.dueAmount,
  };
}
