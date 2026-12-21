import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
import {refundShare} from "../../domain/src/offline-pricing";
import { divRoundHalfUp, toSafeNumber } from "../../domain/src/money";

export async function requireDiscountApproval(db:SqliteMigrationAdapter,scope:{userId:string;tenantId:string;branchId:string},subtotal:number,amount:number){
 if(!amount)return;
 const [setting]=await db.query<{max_cashier_discount_bp:number}>("SELECT max_cashier_discount_bp FROM store_settings WHERE tenant_id=?",[scope.tenantId]);
 const limit=setting?.max_cashier_discount_bp??0;
 if(BigInt(amount)*10000n>BigInt(subtotal)*BigInt(limit)){
   await assertLocalAuthorization(db,{...scope,permission:"sales.discount"});
 }
}

export interface LocalSaleItemInput {
  id: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  quantityMilli: number;
  unitPrice: number;
  priceTier: "retail" | "member" | "wholesale";
  unitCost: number;
  lineSubtotal: number;
  discountAmount: number;
  lineTotal: number;
}

export interface LocalSalePaymentInput {
  id: string;
  paymentMethodId: string;
  type: "cash" | "transfer" | "qris" | "ewallet" | "card";
  amount: number;
  tendered: number;
  reference?: string | null;
  createdAt: string;
}

export interface LocalSaleCommitInput {
  tenantId: string;
  saleId: string;
  clientTxId: string;
  branchId: string;
  warehouseId: string;
  cashierId: string;
  customerId?: string | null;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscount?: number;
  cashSessionId?: string | null;
  createdAt: string;
  dueDate?: string | null;
  source: "online" | "offline";
  deviceId?: string | null;
  clientCreatedAt?: string | null;
  note?: string | null;
  priceTier: "retail" | "member" | "wholesale";
  subtotal: number;
  itemDiscountTotal: number;
  transactionDiscount: number;
  taxableAmount: number;
  taxRateBp: number;
  taxInclusive: boolean;
  taxAmount: number;
  shippingFee: number;
  grandTotal: number;
  paidAmount: number;
  tenderedAmount: number;
  changeAmount: number;
  dueAmount: number;
  totalCost: number;
  needsReview?: boolean;
  reviewReason?: string | null;
  items: LocalSaleItemInput[];
  payments: LocalSalePaymentInput[];
}

export interface LocalSaleCommitResult {
  saleId: string;
  invoiceNumber: string;
  duplicate: boolean;
}

interface ExistingSale extends Record<string, unknown> {
  id: string;
  invoice_number: string;
  branch_id: string;
  warehouse_id: string;
  cashier_id: string;
  customer_id: string | null;
  cash_session_id: string | null;
  price_tier: string;
  subtotal: number;
  item_discount_total: number;
  transaction_discount: number;
  taxable_amount: number;
  tax_rate_bp: number;
  tax_inclusive: number;
  tax_amount: number;
  shipping_fee: number;
  grand_total: number;
  paid_amount: number;
  tendered_amount: number;
  change_amount: number;
  due_amount: number;
  due_date: string | null;
  total_cost: number;
  note: string | null;
  source: string;
  device_id: string | null;
  client_created_at: string | null;
  needs_review: number;
  review_reason: string | null;
  created_at: string;
}

interface BranchRow extends Record<string, unknown> {
  code: string;
}

interface SequenceRow extends Record<string, unknown> {
  last_value: number;
}

interface VariantRow extends Record<string, unknown> {
  id: string;
  product_name: string;
  sku: string;
  track_stock: number;
  is_available: number | null;
  status: string;
  deleted_at: string | null;
}

interface PaymentMethodRow extends Record<string, unknown> {
  id: string;
  type: string;
  is_active: number;
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} harus berupa bilangan bulat nonnegatif.`);
  }
}

function assertSaleTotals(input: LocalSaleCommitInput): void {
  for (const [field, value] of Object.entries({
    subtotal: input.subtotal,
    itemDiscountTotal: input.itemDiscountTotal,
    transactionDiscount: input.transactionDiscount,
    taxableAmount: input.taxableAmount,
    taxRateBp: input.taxRateBp,
    taxAmount: input.taxAmount,
    shippingFee: input.shippingFee,
    grandTotal: input.grandTotal,
    paidAmount: input.paidAmount,
    tenderedAmount: input.tenderedAmount,
    changeAmount: input.changeAmount,
    dueAmount: input.dueAmount,
    totalCost: input.totalCost,
    loyaltyPointsRedeemed: input.loyaltyPointsRedeemed ?? 0,
    loyaltyDiscount: input.loyaltyDiscount ?? 0,
  })) assertNonNegativeInteger(value, field);

  if ((input.loyaltyPointsRedeemed ?? 0) > 0 !== ((input.loyaltyDiscount ?? 0) > 0)) {
    throw new Error("Penukaran poin dan nilai diskon harus diisi bersamaan.");
  }
  if ((input.loyaltyPointsRedeemed ?? 0) > 0 && !input.customerId) {
    throw new Error("Penukaran poin harus terkait pelanggan.");
  }
  if (input.items.length === 0) throw new Error("Penjualan harus memiliki minimal satu item.");
  if (input.grandTotal !== input.taxableAmount + (input.taxInclusive ? 0 : input.taxAmount) + input.shippingFee) {
    throw new Error("Komponen total penjualan tidak konsisten.");
  }
  if (input.paidAmount + input.dueAmount !== input.grandTotal) {
    throw new Error("Pembayaran dan sisa tagihan tidak sama dengan total penjualan.");
  }
  const paymentTotal = input.payments.reduce((sum, payment) => sum + payment.amount, 0);
  const tenderedTotal = input.payments.reduce((sum, payment) => sum + payment.tendered, 0);
  if (paymentTotal !== input.paidAmount || tenderedTotal !== input.tenderedAmount) {
    throw new Error("Rincian pembayaran tidak sama dengan ringkasan pembayaran.");
  }
  if (input.changeAmount !== input.tenderedAmount - input.paidAmount) {
    throw new Error("Uang kembalian tidak konsisten dengan nominal yang diterima.");
  }
  if (input.dueAmount > 0 && !input.customerId) {
    throw new Error("Penjualan kredit harus memiliki pelanggan.");
  }
  if (!Number.isSafeInteger(input.taxRateBp) || input.taxRateBp > 10_000) {
    throw new Error("Tarif pajak harus berada pada rentang 0–100%.");
  }
  if (input.transactionDiscount > input.subtotal - input.itemDiscountTotal) {
    throw new Error("Diskon transaksi melebihi subtotal setelah diskon item.");
  }
  if (input.taxableAmount !== input.subtotal - input.itemDiscountTotal - input.transactionDiscount) {
    throw new Error("Dasar pengenaan pajak tidak cocok dengan subtotal dan diskon.");
  }
  if (input.taxInclusive && input.taxAmount > input.taxableAmount) {
    throw new Error("Pajak inklusif tidak boleh melebihi dasar pengenaan pajak.");
  }

  const lineSubtotal = input.items.reduce((sum, item) => sum + item.lineSubtotal, 0);
  const lineDiscount = input.items.reduce((sum, item) => sum + item.discountAmount, 0);
  if (!Number.isSafeInteger(lineSubtotal) || !Number.isSafeInteger(lineDiscount) ||
      lineSubtotal !== input.subtotal || lineDiscount !== input.itemDiscountTotal) {
    throw new Error("Subtotal atau diskon item tidak cocok dengan rincian barang.");
  }
  let expectedTotalCost = 0;
  for (const item of input.items) {
    assertNonNegativeInteger(item.quantityMilli, "quantityMilli");
    assertNonNegativeInteger(item.unitPrice, "unitPrice");
    assertNonNegativeInteger(item.unitCost, "unitCost");
    assertNonNegativeInteger(item.lineSubtotal, "lineSubtotal");
    assertNonNegativeInteger(item.discountAmount, "discountAmount");
    assertNonNegativeInteger(item.lineTotal, "lineTotal");
    const expectedLineSubtotal = toSafeNumber(
      divRoundHalfUp(BigInt(item.unitPrice) * BigInt(item.quantityMilli), 1000n),
    );
    expectedTotalCost += toSafeNumber(
      divRoundHalfUp(BigInt(item.unitCost) * BigInt(item.quantityMilli), 1000n),
    );
    if (
      item.quantityMilli === 0 ||
      item.lineSubtotal !== expectedLineSubtotal ||
      item.lineTotal !== item.lineSubtotal - item.discountAmount
    ) {
      throw new Error("Rincian item penjualan tidak valid.");
    }
  }
  if (!Number.isSafeInteger(expectedTotalCost) || expectedTotalCost !== input.totalCost) {
    throw new Error("Total harga pokok tidak cocok dengan rincian item.");
  }
  for (const payment of input.payments) {
    if (!Number.isSafeInteger(payment.amount) || payment.amount <= 0 ||
        !Number.isSafeInteger(payment.tendered) || payment.tendered < payment.amount) {
      throw new Error("Rincian pembayaran tidak valid.");
    }
  }
}

/**
 * Persists an already-priced sale atomically to local SQLite.
 * Pricing is intentionally calculated by the shared domain layer before
 * calling this function; this layer rechecks arithmetic and authoritative
 * local catalog, payment, customer-credit, and stock constraints.
 */
export async function commitLocalSale(
  database: SqliteMigrationAdapter,
  input: LocalSaleCommitInput,
): Promise<LocalSaleCommitResult> {
  assertSaleTotals(input);

  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.cashierId,
      tenantId: input.tenantId,
      permission: "sales.create",
      branchId: input.branchId,
    });
    await requireDiscountApproval(database,{userId:input.cashierId,tenantId:input.tenantId,branchId:input.branchId},
      input.subtotal,input.itemDiscountTotal+input.transactionDiscount);
    if (input.dueAmount > 0) {
      await assertLocalAuthorization(database, {
        userId: input.cashierId,
        tenantId: input.tenantId,
        permission: "sales.credit",
        branchId: input.branchId,
      });
    }
    const existing = await database.query<ExistingSale>(
      `SELECT id, invoice_number, branch_id, warehouse_id, cashier_id, customer_id,
        cash_session_id, price_tier, subtotal, item_discount_total, transaction_discount,
        taxable_amount, tax_rate_bp, tax_inclusive, tax_amount, shipping_fee, grand_total,
        paid_amount, tendered_amount, change_amount, due_amount, due_date, total_cost,
        note, source, device_id, client_created_at, needs_review, review_reason, created_at
       FROM sales WHERE tenant_id = ? AND client_tx_id = ?;`,
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) {
      const sale = existing[0];
      if (sale.branch_id !== input.branchId) {
        throw new Error("ID transaksi ini sudah digunakan pada cabang lain.");
      }

      // An idempotency key may only replay the same business operation.
      // Reusing it with a changed header, item, or payment payload must not
      // silently return an unrelated earlier sale as a successful retry.
      const sameHeader =
        sale.warehouse_id === input.warehouseId &&
        sale.cashier_id === input.cashierId &&
        sale.customer_id === (input.customerId ?? null) &&
        sale.cash_session_id === (input.cashSessionId ?? null) &&
        sale.price_tier === input.priceTier &&
        Number(sale.subtotal) === input.subtotal &&
        Number(sale.item_discount_total) === input.itemDiscountTotal &&
        Number(sale.transaction_discount) === input.transactionDiscount &&
        Number(sale.taxable_amount) === input.taxableAmount &&
        Number(sale.tax_rate_bp) === input.taxRateBp &&
        Number(sale.tax_inclusive) === (input.taxInclusive ? 1 : 0) &&
        Number(sale.tax_amount) === input.taxAmount &&
        Number(sale.shipping_fee) === input.shippingFee &&
        Number(sale.grand_total) === input.grandTotal &&
        Number(sale.paid_amount) === input.paidAmount &&
        Number(sale.tendered_amount) === input.tenderedAmount &&
        Number(sale.change_amount) === input.changeAmount &&
        Number(sale.due_amount) === input.dueAmount &&
        sale.due_date === (input.dueDate ?? null) &&
        Number(sale.total_cost) === input.totalCost &&
        sale.note === (input.note ?? null) &&
        sale.source === input.source &&
        sale.device_id === (input.deviceId ?? null) &&
        sale.client_created_at === (input.clientCreatedAt ?? null) &&
        Number(sale.needs_review) === (input.needsReview ? 1 : 0) &&
        sale.review_reason === (input.reviewReason ?? null) &&
        sale.created_at === input.createdAt;

      const storedItems = await database.query<{
        variant_id: string; product_name: string; variant_name: string; sku: string;
        quantity_milli: number; unit_price: number; price_tier: string; unit_cost: number;
        line_subtotal: number; discount_amount: number; line_total: number;
      }>(
        `SELECT variant_id, product_name, variant_name, sku, quantity_milli,
          unit_price, price_tier, unit_cost, line_subtotal, discount_amount, line_total
         FROM sale_items WHERE tenant_id = ? AND sale_id = ?;`,
        [input.tenantId, sale.id],
      );
      const storedPayments = await database.query<{
        payment_method_id: string; type: string; amount: number; tendered: number;
        reference: string | null; created_at: string;
      }>(
        `SELECT payment_method_id, type, amount, tendered, reference, created_at
         FROM sale_payments WHERE tenant_id = ? AND sale_id = ?;`,
        [input.tenantId, sale.id],
      );
      const expectedItems = input.items.map((item) => ({
        variant_id: item.variantId, product_name: item.productName,
        variant_name: item.variantName, sku: item.sku, quantity_milli: item.quantityMilli,
        unit_price: item.unitPrice, price_tier: item.priceTier, unit_cost: item.unitCost,
        line_subtotal: item.lineSubtotal, discount_amount: item.discountAmount, line_total: item.lineTotal,
      }));
      const expectedPayments = input.payments.map((payment) => ({
        payment_method_id: payment.paymentMethodId, type: payment.type,
        amount: payment.amount, tendered: payment.tendered,
        reference: payment.reference ?? null, created_at: payment.createdAt,
      }));
      const stableSort = <T>(rows: T[]) =>
        rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const sameItems = JSON.stringify(stableSort(storedItems.map((row) => ({
        variant_id: row.variant_id, product_name: row.product_name,
        variant_name: row.variant_name, sku: row.sku, quantity_milli: Number(row.quantity_milli),
        unit_price: Number(row.unit_price), price_tier: row.price_tier, unit_cost: Number(row.unit_cost),
        line_subtotal: Number(row.line_subtotal), discount_amount: Number(row.discount_amount),
        line_total: Number(row.line_total),
      })))) === JSON.stringify(stableSort(expectedItems));
      const samePayments = JSON.stringify(stableSort(storedPayments.map((row) => ({
        payment_method_id: row.payment_method_id, type: row.type,
        amount: Number(row.amount), tendered: Number(row.tendered),
        reference: row.reference, created_at: row.created_at,
      })))) === JSON.stringify(stableSort(expectedPayments));

      if (!sameHeader || !sameItems || !samePayments) {
        throw new Error("ID transaksi penjualan sudah digunakan untuk data yang berbeda.");
      }
      return { saleId: sale.id, invoiceNumber: sale.invoice_number, duplicate: true };
    }

    if (input.cashSessionId) {
      const cashSessions = await database.query<{ id: string }>(
        `SELECT id FROM cash_sessions
         WHERE tenant_id = ? AND id = ? AND branch_id = ? AND cashier_id = ? AND closed_at IS NULL;`,
        [input.tenantId, input.cashSessionId, input.branchId, input.cashierId],
      );
      if (!cashSessions[0]) throw new Error("Sesi kas tidak ditemukan atau sudah ditutup.");
    }

    if ((input.loyaltyPointsRedeemed ?? 0) > 0) {
      const rules = await database.query<{is_active:number;point_value:number;min_redeem_points:number;max_redeem_bp:number}>(
        "SELECT is_active,point_value,min_redeem_points,max_redeem_bp FROM loyalty_rules WHERE tenant_id=?;",
        [input.tenantId],
      );
      const rule = rules[0];
      const points = input.loyaltyPointsRedeemed!;
      const discount = input.loyaltyDiscount!;
      if (!rule || rule.is_active !== 1) throw new Error("Program poin belum aktif.");
      if (points < Number(rule.min_redeem_points) || points * Number(rule.point_value) !== discount) {
        throw new Error("Nilai penukaran poin tidak sesuai aturan program.");
      }
      const maxDiscount = Math.floor((input.subtotal - input.itemDiscountTotal) * Number(rule.max_redeem_bp) / 10_000);
      if (discount > maxDiscount) throw new Error("Diskon poin melebihi batas program.");
      const customer = await database.query<{points_balance:number;deleted_at:string|null}>(
        "SELECT points_balance,deleted_at FROM customers WHERE tenant_id=? AND id=?;",
        [input.tenantId,input.customerId!],
      );
      if (!customer[0] || customer[0].deleted_at || Number(customer[0].points_balance) < points) {
        throw new Error("Saldo poin pelanggan tidak mencukupi.");
      }
      if (input.transactionDiscount < discount) throw new Error("Diskon transaksi tidak mencakup penukaran poin.");
    }

    const branch = await database.query<BranchRow>(
      "SELECT code FROM branches WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.branchId],
    );
    if (!branch[0]) throw new Error("Cabang tidak ditemukan.");

    const warehouses = await database.query<{ id: string }>(
      "SELECT id FROM warehouses WHERE tenant_id = ? AND id = ? AND branch_id = ? AND status = 'active';",
      [input.tenantId, input.warehouseId, input.branchId],
    );
    if (!warehouses[0]) throw new Error("Gudang transaksi tidak aktif atau bukan milik cabang ini.");

    const variantIds = [...new Set(input.items.map((item) => item.variantId))];
    const variants = await database.query<VariantRow>(
      `SELECT pv.id, p.name AS product_name, pv.sku, p.track_stock, p.status, p.deleted_at,
        bp.is_available
       FROM product_variants pv
       JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
       LEFT JOIN branch_products bp ON bp.tenant_id = pv.tenant_id
        AND bp.branch_id = ? AND bp.variant_id = pv.id
       WHERE pv.tenant_id = ? AND pv.id IN (${variantIds.map(() => "?").join(",")})
        AND pv.status = 'active' AND pv.deleted_at IS NULL;`,
      [input.branchId, input.tenantId, ...variantIds],
    );
    const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
    if (variantMap.size !== variantIds.length) throw new Error("Satu atau lebih produk tidak aktif atau tidak ditemukan.");



    for (const item of input.items) {
      const variant = variantMap.get(item.variantId)!;
      if (variant.status !== "active" || variant.deleted_at || variant.is_available === 0) {
        throw new Error("Produk tidak tersedia pada cabang ini.");
      }
    }

    // Aggregate repeated cart lines and validate against the authoritative
    // warehouse balance while BEGIN IMMEDIATE holds the SQLite write lock.
    // This prevents concurrent checkouts from overselling the same stock.
    const requestedByVariant = new Map<string, number>();
    for (const item of input.items) {
      const next = (requestedByVariant.get(item.variantId) ?? 0) + item.quantityMilli;
      if (!Number.isSafeInteger(next)) {
        throw new Error("Total kuantitas penjualan melebihi batas yang didukung.");
      }
      requestedByVariant.set(item.variantId, next);
    }
    const stockTrackedIds = [...requestedByVariant.keys()].filter(
      (id) => variantMap.get(id)?.track_stock === 1,
    );
    const [policy]=await database.query<{allow_negative_stock:number}>("SELECT allow_negative_stock FROM store_settings WHERE tenant_id=?",[input.tenantId]);
    if (stockTrackedIds.length > 0 && policy?.allow_negative_stock!==1) {
      const stockRows = await database.query<{ variant_id: string; quantity_milli: number }>(
        `SELECT variant_id, quantity_milli FROM stock_balances
         WHERE tenant_id = ? AND warehouse_id = ?
           AND variant_id IN (${stockTrackedIds.map(() => "?").join(",")});`,
        [input.tenantId, input.warehouseId, ...stockTrackedIds],
      );
      const availableByVariant = new Map(
        stockRows.map((row) => [row.variant_id, Number(row.quantity_milli)]),
      );
      for (const id of stockTrackedIds) {
        const variant = variantMap.get(id)!;
        const available = availableByVariant.get(id) ?? 0;
        const requested = requestedByVariant.get(id)!;
        if (available < requested) {
          const formatQuantity = (milli: number) =>
            new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(milli / 1000);
          throw new Error(
            `Stok tidak mencukupi untuk ${variant.product_name} (SKU ${variant.sku}). ` +
            `Tersedia ${formatQuantity(available)}, diminta ${formatQuantity(requested)}.`,
          );
        }
      }
    }

    const methods = await database.query<PaymentMethodRow>(
      `SELECT id, type, is_active FROM payment_methods
       WHERE tenant_id = ? AND id IN (${input.payments.map(() => "?").join(",")});`,
      [input.tenantId, ...input.payments.map((payment) => payment.paymentMethodId)],
    );
    const methodMap = new Map(methods.map((method) => [method.id, method]));
    for (const payment of input.payments) {
      const method = methodMap.get(payment.paymentMethodId);
      if (!method || method.is_active !== 1 || method.type !== payment.type) {
        throw new Error("Metode pembayaran tidak aktif atau jenisnya tidak sesuai.");
      }
    }

    if (input.customerId) {
      const customers = await database.query<{
        id: string;
        deleted_at: string | null;
        credit_limit: number | null;
      }>(
        "SELECT id, deleted_at, credit_limit FROM customers WHERE tenant_id = ? AND id = ?;",
        [input.tenantId, input.customerId],
      );
      const customer = customers[0];
      if (!customer || customer.deleted_at) throw new Error("Pelanggan tidak ditemukan atau sudah diarsipkan.");
      if (input.dueAmount > 0 && customer.credit_limit !== null) {
        const outstanding = await database.query<{ total: number }>(
          "SELECT COALESCE(SUM(balance), 0) AS total FROM active_receivables WHERE tenant_id = ? AND customer_id = ?;",
          [input.tenantId, input.customerId],
        );
        if (Number(outstanding[0]?.total ?? 0) + input.dueAmount > customer.credit_limit) {
          throw new Error("Batas kredit pelanggan terlampaui.");
        }
      }
    }

    const period = new Date(Date.parse(input.createdAt)+7*3600000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) throw new Error("Tanggal transaksi tidak valid.");
    const businessSettings = await database.query<{invoice_prefix:string;invoice_reset:string;allow_credit_sales:number}>(
      "SELECT invoice_prefix,invoice_reset,allow_credit_sales FROM store_settings WHERE tenant_id=? LIMIT 1;",
      [input.tenantId],
    );
    const businessSetting = businessSettings[0];
    if (input.dueAmount > 0 && businessSetting?.allow_credit_sales === 0) {
      throw new Error("Penjualan kredit dinonaktifkan pada pengaturan usaha.");
    }
    const reset = businessSetting?.invoice_reset ?? "daily";
    const sequencePeriod = reset === "never" ? "0001-01-01"
      : reset === "yearly" ? `${period.slice(0,4)}-01-01`
      : reset === "monthly" ? `${period.slice(0,7)}-01`
      : period;
    const sequence = await database.query<SequenceRow>(
      `INSERT INTO invoice_sequences (tenant_id, branch_id, doc_type, period, last_value)
       VALUES (?, ?, 'sale', ?, 1)
       ON CONFLICT(branch_id, doc_type, period)
       DO UPDATE SET last_value = last_value + 1
       RETURNING last_value;`,
      [input.tenantId, input.branchId, sequencePeriod],
    );
    const prefix = businessSetting?.invoice_prefix?.trim() || "";
    const invoiceParts = [prefix, branch[0].code, sequencePeriod.replaceAll("-", ""), String(sequence[0]?.last_value).padStart(6, "0")].filter(Boolean);
    const invoiceNumber = invoiceParts.join("-");

    await database.query(
      `INSERT INTO sales (
        id, tenant_id, client_tx_id, invoice_number, branch_id, warehouse_id,
        cashier_id, customer_id, cash_session_id, status, payment_status, price_tier,
        subtotal, item_discount_total, transaction_discount, taxable_amount,
        tax_rate_bp, tax_inclusive, tax_amount, shipping_fee, grand_total,
        paid_amount, tendered_amount, change_amount, due_amount, due_date,
        total_cost, note, source, device_id, client_created_at, needs_review,
        review_reason, created_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      ) RETURNING id;`,
      [
        input.saleId, input.tenantId, input.clientTxId, invoiceNumber, input.branchId,
        input.warehouseId, input.cashierId, input.customerId ?? null, input.cashSessionId ?? null,
        input.dueAmount === 0 ? "paid" : input.paidAmount === 0 ? "unpaid" : "partial",
        input.priceTier, input.subtotal, input.itemDiscountTotal, input.transactionDiscount,
        input.taxableAmount, input.taxRateBp, input.taxInclusive ? 1 : 0, input.taxAmount,
        input.shippingFee, input.grandTotal, input.paidAmount, input.tenderedAmount,
        input.changeAmount, input.dueAmount, input.dueDate ?? null, input.totalCost,
        input.note ?? null, input.source, input.deviceId ?? null, input.clientCreatedAt ?? null,
        input.needsReview ? 1 : 0, input.reviewReason ?? null, input.createdAt,
      ],
    );

    if ((input.loyaltyPointsRedeemed ?? 0) > 0 && input.customerId) {
      const points = input.loyaltyPointsRedeemed!;
      const customer = await database.query<{points_balance:number}>(
        "SELECT points_balance FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",
        [input.tenantId,input.customerId],
      );
      const balanceAfter = Number(customer[0]?.points_balance ?? 0) - points;
      if (!customer[0] || balanceAfter < 0) throw new Error("Saldo poin pelanggan tidak mencukupi.");
      const transactionId = "loyalty-sale-" + input.saleId;
      await database.query(
        `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,sale_id,expires_at,note,created_by,created_at)
         VALUES(?,?,?,'redeem',?,?,?,NULL,?,?,?) RETURNING id;`,
        [transactionId,input.tenantId,input.customerId,-points,balanceAfter,input.saleId,
          "Penukaran poin untuk transaksi " + invoiceNumber,input.cashierId,input.createdAt],
      );
      await database.query(
        `INSERT INTO loyalty_redemptions(id,tenant_id,customer_id,sale_id,loyalty_transaction_id,points,value_amount,created_at)
         VALUES(?,?,?,?,?,?,?,?) RETURNING id;`,
        ["loyalty-redemption-" + input.saleId,input.tenantId,input.customerId,input.saleId,
          transactionId,points,input.loyaltyDiscount!,input.createdAt],
      );
    }



    for (const item of input.items) {
      await database.query(
        `INSERT INTO sale_items (
          id, tenant_id, sale_id, variant_id, product_name, variant_name, sku,
          quantity_milli, unit_price, price_tier, unit_cost, line_subtotal,
          discount_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          item.id, input.tenantId, input.saleId, item.variantId, item.productName,
          item.variantName, item.sku, item.quantityMilli, item.unitPrice,
          item.priceTier, item.unitCost, item.lineSubtotal, item.discountAmount, item.lineTotal,
        ],
      );
      if (variantMap.get(item.variantId)?.track_stock === 1) {
        await database.query(
          `INSERT INTO stock_movements (
            id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
            quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, 'sale', ?, ?, 'sale', ?, ?, ?, ?) RETURNING id;`,
          [
            `sale-${item.id}`, input.tenantId, input.branchId, input.warehouseId,
            item.variantId, -item.quantityMilli, item.unitCost, input.saleId,
            `Penjualan ${invoiceNumber}`, input.cashierId, input.createdAt,
          ],
        );
      }
    }

    for (const payment of input.payments) {
      await database.query(
        `INSERT INTO sale_payments (
          id, tenant_id, sale_id, payment_method_id, type, amount, tendered, reference, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          payment.id, input.tenantId, input.saleId, payment.paymentMethodId,
          payment.type, payment.amount, payment.tendered, payment.reference ?? null, payment.createdAt,
        ],
      );
    }

    if (input.customerId) {
      await database.query(
        "UPDATE customers SET total_spent = total_spent + ?, updated_at = ? WHERE tenant_id = ? AND id = ? RETURNING id;",
        [input.grandTotal, input.createdAt, input.tenantId, input.customerId],
      );

      const customerRows = await database.query<{
        points_balance: number; total_spent: number; is_member: number; membership_id: string | null;
      }>(
        "SELECT points_balance,total_spent,is_member,membership_id FROM customers WHERE tenant_id = ? AND id = ?;",
        [input.tenantId, input.customerId],
      );
      const customerAfterSale = customerRows[0];
      if (!customerAfterSale) throw new Error("Pelanggan tidak ditemukan setelah transaksi.");

      let pointMultiplierBp = 10_000;
      if (customerAfterSale.is_member === 1) {
        const eligibleMemberships = await database.query<{ id: string; point_multiplier_bp: number }>(
          `SELECT id,point_multiplier_bp FROM memberships
           WHERE tenant_id=? AND min_total_spent<=?
           ORDER BY min_total_spent DESC,sort_order ASC,name COLLATE NOCASE LIMIT 1;`,
          [input.tenantId, Number(customerAfterSale.total_spent)],
        );
        if (eligibleMemberships[0]) {
          pointMultiplierBp = Number(eligibleMemberships[0].point_multiplier_bp);
          if (customerAfterSale.membership_id !== eligibleMemberships[0].id) {
            await database.query(
              "UPDATE customers SET membership_id=?,updated_at=? WHERE tenant_id=? AND id=?;",
              [eligibleMemberships[0].id,input.createdAt,input.tenantId,input.customerId],
            );
          }
        } else if (customerAfterSale.membership_id) {
          const currentMembership = await database.query<{ point_multiplier_bp: number }>(
            "SELECT point_multiplier_bp FROM memberships WHERE tenant_id=? AND id=?;",
            [input.tenantId,customerAfterSale.membership_id],
          );
          if (currentMembership[0]) pointMultiplierBp = Number(currentMembership[0].point_multiplier_bp);
        }
      }

      const loyaltyRules = await database.query<{
        is_active: number;
        spend_per_point: number;
        expiry_days: number | null;
      }>(
        "SELECT is_active, spend_per_point, expiry_days FROM loyalty_rules WHERE tenant_id = ?;",
        [input.tenantId],
      );
      const rule = loyaltyRules[0];
      if (rule?.is_active === 1) {
        const pointsBig = (BigInt(input.grandTotal) * BigInt(pointMultiplierBp)) /
          (BigInt(Number(rule.spend_per_point)) * 10_000n);
        const points = Number(pointsBig);
        if (!Number.isSafeInteger(points)) throw new Error("Perolehan poin tidak valid.");
        if (points > 0) {
          const balanceAfter = Number(customerAfterSale.points_balance) + points;
          if (!Number.isSafeInteger(balanceAfter) || balanceAfter < 0) {
            throw new Error("Saldo poin pelanggan tidak valid.");
          }
          let expiresAt: string | null = null;
          if (rule.expiry_days !== null) {
            const createdTime = Date.parse(input.createdAt);
            if (!Number.isFinite(createdTime)) throw new Error("Tanggal transaksi untuk masa berlaku poin tidak valid.");
            expiresAt = new Date(createdTime + Number(rule.expiry_days) * 86_400_000).toISOString();
          }
          await database.query(
            `INSERT INTO loyalty_transactions (
              id, tenant_id, customer_id, type, points, balance_after,
              sale_id, expires_at, note, created_by, created_at
            ) VALUES (?, ?, ?, 'earn', ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
            [
              `loyalty-earn-${input.saleId}`, input.tenantId, input.customerId,
              points, balanceAfter, input.saleId, expiresAt,
              `Poin dari penjualan ${invoiceNumber}`, input.cashierId, input.createdAt,
            ],
          );
        }
      }
    }
    if (input.dueAmount > 0 && input.customerId) {
      await database.query(
        `INSERT INTO receivables (
          id, tenant_id, customer_id, sale_id, branch_id, original_amount,
          due_date, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          `ar-${input.saleId}`, input.tenantId, input.customerId, input.saleId,
          input.branchId, input.dueAmount, input.dueDate ?? null, input.createdAt, input.createdAt,
        ],
      );
    }

    return { saleId: input.saleId, invoiceNumber, duplicate: false };
  });
}


export interface LocalSaleHistoryRow extends Record<string, unknown> {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  customerName: string | null;
  cashierName: string;
  status: "completed" | "voided" | "partially_returned" | "returned";
  paymentStatus: "paid" | "partial" | "unpaid";
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  itemCount: number;
}

export async function listLocalSales(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; search?: string },
): Promise<LocalSaleHistoryRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId,
    tenantId: input.tenantId,
    permission: "sales.view",
    branchId: input.branchId,
  });
  const search = (input.search ?? "").trim().slice(0, 100);
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return database.query<LocalSaleHistoryRow>(
    `SELECT s.id, s.invoice_number AS invoiceNumber, s.created_at AS createdAt,
       c.name AS customerName, p.full_name AS cashierName, s.status,
       s.payment_status AS paymentStatus, s.grand_total AS grandTotal,
       s.paid_amount AS paidAmount, s.due_amount AS dueAmount,
       (SELECT COUNT(*) FROM sale_items si WHERE si.tenant_id = s.tenant_id AND si.sale_id = s.id) AS itemCount
     FROM sales s
     LEFT JOIN customers c ON c.tenant_id = s.tenant_id AND c.id = s.customer_id
     JOIN profiles p ON p.id = s.cashier_id
     WHERE s.tenant_id = ? AND s.branch_id = ?
       AND (? = '' OR s.invoice_number LIKE ? ESCAPE '\\'
         OR c.name LIKE ? ESCAPE '\\')
     ORDER BY s.created_at DESC, s.invoice_number DESC
     LIMIT 200;`,
    [input.tenantId, input.branchId, search, pattern, pattern],
  );
}


export interface LocalSaleDetail extends LocalSaleHistoryRow {
  branchName:string; note:string|null; subtotal:number; itemDiscountTotal:number;
  transactionDiscount:number; taxAmount:number; shippingFee:number;
  payments:Array<{id:string;methodName:string;type:string;amount:number;reference:string|null;createdAt:string}>;
  items:Array<{id:string;productName:string;variantName:string;sku:string;quantityMilli:number;unitPrice:number;discountAmount:number;lineTotal:number;returnedQuantityMilli:number}>;
}
export async function getLocalSaleDetail(database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;saleId:string}):Promise<LocalSaleDetail|null>{
  await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"sales.view",branchId:input.branchId});
  const rows=await database.query<LocalSaleDetail>(
    `SELECT s.id,s.invoice_number AS invoiceNumber,s.created_at AS createdAt,c.name AS customerName,
      p.full_name AS cashierName,s.status,s.payment_status AS paymentStatus,s.grand_total AS grandTotal,
      s.paid_amount AS paidAmount,s.due_amount AS dueAmount,
      (SELECT COUNT(*) FROM sale_items si WHERE si.tenant_id=s.tenant_id AND si.sale_id=s.id) AS itemCount,
      b.name AS branchName,s.note,s.subtotal,s.item_discount_total AS itemDiscountTotal,
      s.transaction_discount AS transactionDiscount,s.tax_amount AS taxAmount,s.shipping_fee AS shippingFee
     FROM sales s LEFT JOIN customers c ON c.tenant_id=s.tenant_id AND c.id=s.customer_id
     JOIN profiles p ON p.id=s.cashier_id JOIN branches b ON b.tenant_id=s.tenant_id AND b.id=s.branch_id
     WHERE s.tenant_id=? AND s.branch_id=? AND s.id=? LIMIT 1;`,
    [input.tenantId,input.branchId,input.saleId]);
  if(!rows[0])return null;
  const [items,payments]=await Promise.all([
    database.query<LocalSaleDetail["items"][number]>(
      `SELECT id,product_name AS productName,variant_name AS variantName,sku,
        quantity_milli AS quantityMilli,unit_price AS unitPrice,discount_amount AS discountAmount,
        line_total AS lineTotal,returned_quantity_milli AS returnedQuantityMilli
       FROM sale_items WHERE tenant_id=? AND sale_id=? ORDER BY rowid;`,[input.tenantId,input.saleId]),
    database.query<LocalSaleDetail["payments"][number]>(
      `SELECT sp.id,pm.name AS methodName,sp.type,sp.amount,sp.reference,sp.created_at AS createdAt
       FROM sale_payments sp JOIN payment_methods pm ON pm.tenant_id=sp.tenant_id AND pm.id=sp.payment_method_id
       WHERE sp.tenant_id=? AND sp.sale_id=? ORDER BY sp.created_at,sp.id;`,[input.tenantId,input.saleId])
  ]);
  return {...rows[0],items,payments};
}


export interface LocalSaleReturnRequest {
  id:string; tenantId:string; userId:string; branchId?:string; saleId:string; refundMethodId?:string|null;
  reason:string; restock:boolean; createdAt:string;
  items:Array<{saleItemId:string;quantityMilli:number}>;
}
export interface LocalSaleReturnResult { id:string; returnNumber:string; refundAmount:number; duplicate:boolean }
export async function processLocalSaleReturn(database:SqliteMigrationAdapter,input:LocalSaleReturnRequest):Promise<LocalSaleReturnResult>{
  const reason=input.reason.trim();
  if(!reason||reason.length>500)throw new Error("Alasan retur wajib diisi (maksimal 500 karakter).");
  if(!input.id||input.id.length>64)throw new Error("ID retur tidak valid.");
  if(input.items.length===0||input.items.length>200)throw new Error("Pilih minimal satu barang untuk diretur.");
  const seen=new Set<string>();
  for(const item of input.items){
    if(!item.saleItemId||seen.has(item.saleItemId))throw new Error("Item retur duplikat atau tidak valid.");
    seen.add(item.saleItemId);
    if(!Number.isSafeInteger(item.quantityMilli)||item.quantityMilli<=0)throw new Error("Jumlah retur harus berupa bilangan positif.");
  }
  if(!Number.isFinite(Date.parse(input.createdAt)))throw new Error("Tanggal retur tidak valid.");
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"sales.return",branchId:input.branchId});
    if(input.branchId && !(await database.query("SELECT id FROM sales WHERE tenant_id=? AND branch_id=? AND id=?",[input.tenantId,input.branchId,input.saleId])).length)
      throw Error("Transaksi tidak ditemukan di cabang ini.");
    const existing=await database.query<{id:string;return_number:string;refund_amount:number;sale_id:string;refund_method_id:string|null;reason:string;restock:number}>(
      "SELECT id,return_number,refund_amount,sale_id,refund_method_id,reason,restock FROM sale_returns WHERE tenant_id=? AND id=?;",[input.tenantId,input.id]);
    if(existing[0]){
      const saved=await database.query<{sale_item_id:string;quantity_milli:number}>(
        "SELECT sale_item_id,quantity_milli FROM sale_return_items WHERE tenant_id=? AND sale_return_id=? ORDER BY sale_item_id;",
        [input.tenantId,input.id]);
      const requested=[...input.items].sort((a,b)=>a.saleItemId.localeCompare(b.saleItemId));
      const sameItems=saved.length===requested.length&&saved.every((row,index)=>row.sale_item_id===requested[index]?.saleItemId&&Number(row.quantity_milli)===requested[index]?.quantityMilli);
      if(existing[0].sale_id!==input.saleId||existing[0].refund_method_id!==(input.refundMethodId??null)||existing[0].reason!==reason||Number(existing[0].restock)!==(input.restock?1:0)||!sameItems){
        throw new Error("ID retur sudah digunakan untuk data yang berbeda.");
      }
      return {id:existing[0].id,returnNumber:existing[0].return_number,refundAmount:Number(existing[0].refund_amount),duplicate:true};
    }
    const auth=await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"sales.return"});
    const saleRows=await database.query<{branch_id:string;warehouse_id:string;customer_id:string|null;grand_total:number;shipping_fee:number;paid_amount:number;status:string;invoice_number:string}>(
      "SELECT branch_id,warehouse_id,customer_id,grand_total,shipping_fee,paid_amount,status,invoice_number FROM sales WHERE tenant_id=? AND id=?;",
      [input.tenantId,input.saleId]);
    const sale=saleRows[0];
    if(!sale||!["completed","partially_returned","returned"].includes(sale.status))throw new Error("Penjualan tidak ditemukan atau dibatalkan.");
    if(auth.branchId&&auth.branchId!==sale.branch_id)throw new Error("Penjualan berada di luar cabang yang diizinkan.");
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"sales.return",branchId:sale.branch_id});
    const items=await database.query<{id:string;variant_id:string;quantity_milli:number;returned_quantity_milli:number;line_total:number}>(
      `SELECT id,variant_id,quantity_milli,returned_quantity_milli,line_total FROM sale_items
       WHERE tenant_id=? AND sale_id=? ORDER BY rowid;`,
      [input.tenantId,input.saleId]);
    const allocation=items.map(i=>({id:i.id,lineTotal:i.line_total,quantityMilli:i.quantity_milli,returnedQuantityMilli:i.returned_quantity_milli}));
    let refundAmount=0;
    const prepared=input.items.map(request=>{
      const sold=items.find(i=>i.id===request.saleItemId);
      if(!sold)throw Error("Barang bukan bagian dari penjualan.");
      if(request.quantityMilli>Number(sold.quantity_milli)-Number(sold.returned_quantity_milli))throw new Error("Jumlah retur melebihi sisa barang yang dapat diretur.");
      const amount=refundShare(allocation,sale.grand_total-sale.shipping_fee,sold.id,request.quantityMilli);
      refundAmount+=amount;
      if(!Number.isSafeInteger(refundAmount))throw new Error("Nilai pengembalian dana tidak valid.");
      return {...request,variantId:sold.variant_id,refundAmount:amount};
    });
    const prior=await database.query<{total:number}>("SELECT COALESCE(SUM(refund_amount),0) AS total FROM sale_returns WHERE tenant_id=? AND sale_id=?;",[input.tenantId,input.saleId]);
    if(refundAmount+Number(prior[0]?.total??0)>Number(sale.paid_amount))throw new Error("Pengembalian dana melebihi jumlah yang sudah dibayar pelanggan.");
    if(refundAmount>0){
      if(!input.refundMethodId)throw new Error("Pilih metode pengembalian dana.");
      const methods=await database.query<{id:string;is_active:number;type:string}>("SELECT id,is_active,type FROM payment_methods WHERE tenant_id=? AND id=?;",[input.tenantId,input.refundMethodId]);
      if(!methods[0]||methods[0].is_active!==1||methods[0].type==="credit")throw new Error("Metode pengembalian dana tidak aktif atau tidak dapat digunakan untuk refund.");
      if(methods[0].type==="cash"){
        const sessions=await database.query<{id:string}>(
          "SELECT id FROM cash_sessions WHERE tenant_id=? AND branch_id=? AND cashier_id=? AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1;",
          [input.tenantId,sale.branch_id,input.userId]);
        if(!sessions[0])throw new Error("Refund tunai memerlukan sesi kas aktif milik kasir pada cabang penjualan.");
        await database.query(
          "INSERT INTO cash_movements(id,tenant_id,cash_session_id,type,amount,reason,created_by,created_at) VALUES(?,?,?,'cash_out',?,?,?,?) RETURNING id;",
          [`sale-return-refund-${input.id}`,input.tenantId,sessions[0].id,refundAmount,`Pengembalian tunai retur ${input.id}`,input.userId,input.createdAt]);
      }
    }
    const date=input.createdAt.slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Tanggal retur tidak valid.");
    const seq=await database.query<{last_value:number}>(
      `INSERT INTO invoice_sequences(tenant_id,branch_id,doc_type,period,last_value)
       VALUES(?,?,'sale_return',?,1)
       ON CONFLICT(branch_id,doc_type,period) DO UPDATE SET last_value=last_value+1
       RETURNING last_value;`,[input.tenantId,sale.branch_id,date]);
    const returnNumber=`RET-${date.replaceAll("-","")}-${String(seq[0]?.last_value??0).padStart(6,"0")}`;
    await database.query(
      `INSERT INTO sale_returns(id,tenant_id,sale_id,return_number,branch_id,warehouse_id,refund_amount,refund_method_id,reason,restock,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id;`,
      [input.id,input.tenantId,input.saleId,returnNumber,sale.branch_id,sale.warehouse_id,refundAmount,input.refundMethodId??null,reason,input.restock?1:0,input.userId,input.createdAt]);
    for(const item of prepared){
      await database.query(
        `INSERT INTO sale_return_items(id,tenant_id,sale_return_id,sale_item_id,variant_id,quantity_milli,refund_amount)
         VALUES(?,?,?,?,?,?,?) RETURNING id;`,
        [`${input.id}-${item.saleItemId}`,input.tenantId,input.id,item.saleItemId,item.variantId,item.quantityMilli,item.refundAmount]);
    }
    if(sale.customer_id){
      await database.query("UPDATE customers SET total_spent=MAX(0,total_spent-?),updated_at=? WHERE tenant_id=? AND id=?;",[refundAmount,input.createdAt,input.tenantId,sale.customer_id]);
      const earn=await database.query<{points:number}>(
        "SELECT COALESCE(SUM(points),0) AS points FROM loyalty_transactions WHERE tenant_id=? AND sale_id=? AND type='earn';",[input.tenantId,input.saleId]);
      const reversed=await database.query<{points:number}>(
        "SELECT COALESCE(SUM(-points),0) AS points FROM loyalty_transactions WHERE tenant_id=? AND sale_id=? AND type='reverse';",[input.tenantId,input.saleId]);
      const earned=Number(earn[0]?.points??0),already=Number(reversed[0]?.points??0);
      const target=Math.min(earned,Math.floor(earned*(Number(prior[0]?.total??0)+refundAmount)/Math.max(1,Number(sale.grand_total))));
      const toReverse=Math.max(0,target-already);
      if(toReverse>0){
        const customer=await database.query<{points_balance:number}>("SELECT points_balance FROM customers WHERE tenant_id=? AND id=?;",[input.tenantId,sale.customer_id]);
        const balance=Number(customer[0]?.points_balance??0);
        if(balance<toReverse)throw new Error("Saldo poin pelanggan tidak mencukupi untuk pembalikan poin retur. Selesaikan penyesuaian poin terlebih dahulu.");
        await database.query(
          `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,sale_id,sale_return_id,note,created_by,created_at)
           VALUES(?,?,?,'reverse',?,?,?,?,?,?,?) RETURNING id;`,
          [`loyalty-return-${input.id}`,input.tenantId,sale.customer_id,-toReverse,balance-toReverse,input.saleId,input.id,`Pembalikan poin retur ${returnNumber}`,input.userId,input.createdAt]);
      }
    }
    return {id:input.id,returnNumber,refundAmount,duplicate:false};
  });
}
