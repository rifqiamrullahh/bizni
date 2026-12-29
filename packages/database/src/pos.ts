import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
import { commitLocalSale } from "./sales";
import type { LocalSaleCommitInput } from "./sales";
import {requireDiscountApproval} from "./sales";
import {parseDiscount} from "../../domain/src/offline-pricing";
import { computeCart, type PricedVariant } from "../../domain/src/pricing";
import { divRoundHalfUp, toSafeNumber } from "../../domain/src/money";

export interface LocalPosCatalogRow {
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  barcode: string | null;
  sellPrice: number;
  branchPrice: number | null;
  costPrice: number;
  wholesalePrice: number | null;
  wholesaleMinQtyMilli: number | null;
  memberPrice: number | null;
  quantityMilli: number;
  minStockMilli: number;
  trackStock: boolean;
  allowDecimal: boolean;
  available: boolean;
}
export interface LocalPosPaymentMethod {
  id: string;
  name: string;
  type: "cash" | "transfer" | "qris" | "ewallet" | "card";
}
export interface LocalPosCheckoutInput {
  userId: string;
  tenantId: string;
  branchId: string;
  lines: Array<{ variantId: string; quantityMilli: number }>;
  discounts?:Record<string,string>; discount?:string; shippingFee?:number;
  dueAmount?: number;
  dueDate?: string | null;
  paymentMethodId?: string;
  payments?: Array<{ paymentMethodId: string; amount: number; tendered: number; reference?: string | null }>;
  cashSessionId: string;
  tendered: number;
  note?: string | null;
  customerId?: string | null;
  redeemPoints?: number;
  sourceCartId?: string;
  clientTxId?: string;
}
export interface LocalPosCheckoutResult {
  saleId: string;
  invoiceNumber: string;
  grandTotal: number;
  paidAmount: number;
  changeAmount: number;
  duplicate: boolean;
  pointsRedeemed: number;
  loyaltyDiscount: number;
}
function positiveInteger(value: unknown, label: string, max = 1_000_000_000): number {
  if (!Number.isSafeInteger(value) || Number(value) <= 0 || Number(value) > max) {
    throw new Error(label + " harus berupa bilangan bulat positif.");
  }
  return Number(value);
}
export async function getLocalPosCatalog(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; search?: string },
): Promise<LocalPosCatalogRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "pos.access", branchId: input.branchId,
  });
  const term = (input.search ?? "").trim().slice(0, 100);
  const rows = await database.query<{
    variant_id: string; product_name: string; variant_name: string; sku: string;
    barcode: string | null; sell_price: number; branch_price: number | null; cost_price: number;
    wholesale_price: number | null; wholesale_min_qty_milli: number | null; member_price: number | null;
    quantity_milli: number | null; min_stock_milli: number; track_stock: number;
    allow_decimal: number; is_available: number | null;
  }>(
    `SELECT pv.id AS variant_id, p.name AS product_name, pv.name AS variant_name, pv.sku,
       (SELECT pb.barcode FROM product_barcodes pb WHERE pb.tenant_id = pv.tenant_id
          AND pb.variant_id = pv.id ORDER BY (pb.barcode=?) DESC,pb.is_primary DESC LIMIT 1) AS barcode,
       pv.sell_price, bp.sell_price AS branch_price, pv.cost_price,
       pv.wholesale_price, pv.wholesale_min_qty_milli, pv.member_price,
       sb.quantity_milli, pv.min_stock_milli, p.track_stock, COALESCE(u.allow_decimal, 0) AS allow_decimal,
       bp.is_available
     FROM product_variants pv
     JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
     LEFT JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.unit_id
     LEFT JOIN branch_products bp ON bp.tenant_id = pv.tenant_id
       AND bp.branch_id = ? AND bp.variant_id = pv.id
     LEFT JOIN warehouses w ON w.tenant_id = pv.tenant_id AND w.branch_id = ?
       AND w.is_default = 1 AND w.status = 'active'
     LEFT JOIN stock_balances sb ON sb.tenant_id = pv.tenant_id
       AND sb.warehouse_id = w.id AND sb.variant_id = pv.id
     WHERE pv.tenant_id = ? AND p.status = 'active' AND p.deleted_at IS NULL
       AND pv.status = 'active' AND pv.deleted_at IS NULL AND COALESCE(bp.is_available, 1) = 1
       AND (? = '' OR p.name LIKE '%' || ? || '%' OR pv.sku LIKE '%' || ? || '%' OR pv.id = ?
         OR EXISTS (SELECT 1 FROM product_barcodes pb2 WHERE pb2.tenant_id = pv.tenant_id
           AND pb2.variant_id = pv.id AND pb2.barcode LIKE '%' || ? || '%'))
     ORDER BY (pv.sku=? OR EXISTS(SELECT 1 FROM product_barcodes bc WHERE bc.tenant_id=pv.tenant_id AND bc.variant_id=pv.id AND bc.barcode=?)) DESC,p.name COLLATE NOCASE, pv.is_default DESC, pv.created_at LIMIT 300;`,
    [term,input.branchId, input.branchId, input.tenantId, term, term, term, term, term,term,term],
  );
  return rows.map(row => ({
    variantId: row.variant_id, productName: row.product_name, variantName: row.variant_name,
    sku: row.sku, barcode: row.barcode, sellPrice: Number(row.sell_price),
    branchPrice: row.branch_price == null ? null : Number(row.branch_price),
    costPrice: Number(row.cost_price),
    wholesalePrice: row.wholesale_price == null ? null : Number(row.wholesale_price),
    wholesaleMinQtyMilli: row.wholesale_min_qty_milli == null ? null : Number(row.wholesale_min_qty_milli),
    memberPrice: row.member_price == null ? null : Number(row.member_price),
    quantityMilli: Number(row.quantity_milli ?? 0), minStockMilli: Number(row.min_stock_milli),
    trackStock: row.track_stock === 1, allowDecimal: row.allow_decimal === 1,
    available: row.is_available !== 0,
  }));
}
export async function getLocalPosPaymentMethods(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<LocalPosPaymentMethod[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "pos.access", branchId: input.branchId,
  });
  const rows = await database.query<{ id: string; name: string; type: LocalPosPaymentMethod["type"] }>(
    `SELECT id, name, type FROM payment_methods
     WHERE tenant_id = ? AND is_active = 1 AND type <> 'credit'
     ORDER BY sort_order, name;`,
    [input.tenantId],
  );
  return rows;
}
export async function checkoutLocalSale(
  database: SqliteMigrationAdapter,
  input: LocalPosCheckoutInput,
): Promise<LocalPosCheckoutResult> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "pos.access", branchId: input.branchId,
  });
  const clientTxId = input.clientTxId ?? randomUUID();
  if (typeof clientTxId !== "string" || clientTxId.length < 1 || clientTxId.length > 64) {
    throw new Error("ID transaksi tidak valid.");
  }
  // Resolve a retry before checking mutable state such as stock, customer points,
  // payment-method status, or cash-session status. A committed checkout must
  // remain safely replayable even after those values have changed.
  const priorSales = await database.query<{
    id:string; invoice_number:string; branch_id:string; grand_total:number;subtotal:number;cashier_id:string;
    paid_amount:number; change_amount:number; item_discount_total:number;
    transaction_discount:number; due_amount:number; points:number|null; value_amount:number|null;
  }>(
    `SELECT s.id,s.invoice_number,s.branch_id,s.subtotal,s.cashier_id,s.grand_total,s.paid_amount,s.change_amount,
       s.item_discount_total,s.transaction_discount,s.due_amount,r.points,r.value_amount
     FROM sales s
     LEFT JOIN loyalty_redemptions r ON r.tenant_id=s.tenant_id AND r.sale_id=s.id
     WHERE s.tenant_id=? AND s.client_tx_id=? LIMIT 1;`,
    [input.tenantId, clientTxId],
  );
  if (priorSales[0]) {
    const prior = priorSales[0];
    if (prior.branch_id !== input.branchId) throw new Error("ID transaksi ini sudah digunakan pada cabang lain.");
    // Replays must enforce the same permissions as a new sale. Otherwise a user
    // who lost sales permissions after checkout could still retrieve its result.
    await assertLocalAuthorization(database, {
      userId: input.userId, tenantId: input.tenantId, permission: "sales.create", branchId: input.branchId,
    });
    if(prior.cashier_id!==input.userId)throw Error("Transaksi milik kasir lain.");
    await requireDiscountApproval(database,{tenantId:input.tenantId,userId:input.userId,branchId:input.branchId},prior.subtotal,prior.item_discount_total+prior.transaction_discount);
    if (Number(prior.due_amount) > 0) {
      await assertLocalAuthorization(database, {
        userId: input.userId, tenantId: input.tenantId, permission: "sales.credit", branchId: input.branchId,
      });
    }
    return {
      saleId:prior.id, invoiceNumber:prior.invoice_number, grandTotal:Number(prior.grand_total),
      paidAmount:Number(prior.paid_amount), changeAmount:Number(prior.change_amount), duplicate:true,
      pointsRedeemed:Number(prior.points ?? 0), loyaltyDiscount:Number(prior.value_amount ?? 0),
    };
  }
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100) {
    throw new Error("Keranjang harus berisi 1–100 item.");
  }
  const quantities = new Map<string, number>();
  for (const line of input.lines) {
    if (typeof line.variantId !== "string" || line.variantId.length < 1 || line.variantId.length > 64) {
      throw new Error("ID varian produk tidak valid.");
    }
    const quantityMilli = positiveInteger(line.quantityMilli, "Kuantitas");
    quantities.set(line.variantId, (quantities.get(line.variantId) ?? 0) + quantityMilli);
  }
  const variantIds = [...quantities.keys()];
  const placeholders = variantIds.map(() => "?").join(",");
  const rows = await database.query<{
    variant_id: string; product_name: string; variant_name: string; sku: string;
    sell_price: number; branch_price: number | null; cost_price: number;
    wholesale_price: number | null; wholesale_min_qty_milli: number | null; member_price: number | null;
    allow_decimal: number; track_stock: number; status: string; deleted_at: string | null;
    product_status: string; product_deleted_at: string | null; is_available: number | null;
  }>(
    `SELECT pv.id AS variant_id, p.name AS product_name, pv.name AS variant_name, pv.sku,
       pv.sell_price, bp.sell_price AS branch_price, pv.cost_price,
       pv.wholesale_price, pv.wholesale_min_qty_milli, pv.member_price,
       COALESCE(u.allow_decimal, 0) AS allow_decimal, p.track_stock,
       pv.status, pv.deleted_at, p.status AS product_status, p.deleted_at AS product_deleted_at,
       bp.is_available
     FROM product_variants pv
     JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
     LEFT JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.unit_id
     LEFT JOIN branch_products bp ON bp.tenant_id = pv.tenant_id
       AND bp.branch_id = ? AND bp.variant_id = pv.id
     WHERE pv.tenant_id = ? AND pv.id IN (${placeholders});`,
    [input.branchId, input.tenantId, ...variantIds],
  );
  const byId = new Map(rows.map(row => [row.variant_id, row]));
  if (byId.size !== variantIds.length) throw new Error("Satu atau lebih produk tidak ditemukan.");
  const priced = new Map<string, PricedVariant>();
  for (const id of variantIds) {
    const row = byId.get(id)!;
    if (row.status !== "active" || row.deleted_at || row.product_status !== "active" ||
        row.product_deleted_at || row.is_available === 0) throw new Error("Produk sudah tidak tersedia.");
    const qty = quantities.get(id)!;
    if (row.allow_decimal !== 1 && qty % 1000 !== 0) throw new Error("Satuan produk ini tidak mengizinkan kuantitas pecahan.");
    priced.set(id, {
      variantId: id, sellPrice: Number(row.sell_price),
      branchPrice: row.branch_price == null ? null : Number(row.branch_price),
      memberPrice: row.member_price == null ? null : Number(row.member_price),
      wholesalePrice: row.wholesale_price == null ? null : Number(row.wholesale_price),
      wholesaleMinQty: row.wholesale_min_qty_milli == null ? null : Number(row.wholesale_min_qty_milli) / 1000,
      allowDecimal: row.allow_decimal === 1,
    });
  }
  let customerId: string | null = null;
  let isMember = false;
  if (input.customerId != null) {
    if (typeof input.customerId !== "string" || input.customerId.length < 1 || input.customerId.length > 64) {
      throw new Error("Pelanggan tidak valid.");
    }
    const customers = await database.query<{ id: string; is_member: number; deleted_at: string | null }>(
      "SELECT id, is_member, deleted_at FROM customers WHERE tenant_id = ? AND id = ? LIMIT 1;",
      [input.tenantId, input.customerId],
    );
    const customer = customers[0];
    if (!customer || customer.deleted_at) throw new Error("Pelanggan tidak ditemukan atau sudah diarsipkan.");
    customerId = customer.id;
    isMember = customer.is_member === 1;
  }
  const settings = await database.query<{ tax_enabled: number; tax_rate_bp: number; tax_inclusive: number }>(
    "SELECT store_name,receipt_header,receipt_footer,tax_enabled, tax_rate_bp, tax_inclusive FROM store_settings WHERE tenant_id = ?;",
    [input.tenantId],
  );
  const setting = settings[0];
  const cartInput = { shippingFee:input.shippingFee??0,transactionDiscount:parseDiscount(input.discount??""),lines: variantIds.map(variantId => ({ variantId, discount:parseDiscount(input.discounts?.[variantId]??""),quantity: quantities.get(variantId)! / 1000 })) };
  const taxConfig = {
    enabled: setting?.tax_enabled === 1, rateBp: Number(setting?.tax_rate_bp ?? 0),
    inclusive: setting?.tax_inclusive === 1,
  };
  const baseTotals = computeCart(cartInput, priced, { isMember, tax: taxConfig });
  const requestedPoints = input.redeemPoints ?? 0;
  if (!Number.isSafeInteger(requestedPoints) || requestedPoints < 0 || requestedPoints > 1_000_000_000) {
    throw new Error("Jumlah poin penukaran tidak valid.");
  }
  let loyaltyDiscount = 0;
  if (requestedPoints > 0) {
    if (!customerId) throw new Error("Pilih pelanggan sebelum menukar poin.");
    const rules = await database.query<{is_active:number;point_value:number;min_redeem_points:number;max_redeem_bp:number}>(
      "SELECT is_active,point_value,min_redeem_points,max_redeem_bp FROM loyalty_rules WHERE tenant_id=?;",
      [input.tenantId],
    );
    const rule = rules[0];
    if (!rule || rule.is_active !== 1) throw new Error("Program poin belum aktif.");
    if (requestedPoints < Number(rule.min_redeem_points)) throw new Error("Jumlah poin belum mencapai minimal penukaran.");
    loyaltyDiscount = requestedPoints * Number(rule.point_value);
    if (!Number.isSafeInteger(loyaltyDiscount) || loyaltyDiscount <= 0) throw new Error("Nilai diskon poin tidak valid.");
    const maxDiscount = Math.floor((baseTotals.subtotal - baseTotals.itemDiscountTotal) * Number(rule.max_redeem_bp) / 10_000);
    if (loyaltyDiscount > maxDiscount || loyaltyDiscount > baseTotals.subtotal - baseTotals.itemDiscountTotal) {
      throw new Error("Diskon poin melebihi batas program untuk transaksi ini.");
    }
    const balanceRows = await database.query<{points_balance:number}>(
      "SELECT points_balance FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",
      [input.tenantId, customerId],
    );
    if (!balanceRows[0] || Number(balanceRows[0].points_balance) < requestedPoints) {
      throw new Error("Saldo poin pelanggan tidak mencukupi.");
    }
  }
  if(loyaltyDiscount>baseTotals.taxableAmount)throw Error("Diskon dan poin melebihi nilai barang.");
  const totals = requestedPoints > 0
    ? computeCart({...cartInput, transactionDiscount:{kind:"amount",value:baseTotals.transactionDiscount+loyaltyDiscount}}, priced, {isMember,tax:taxConfig})
    : baseTotals;
  if (totals.grandTotal <= 0) throw new Error("Total transaksi harus lebih dari Rp0.");
  if (typeof input.cashSessionId !== "string" || input.cashSessionId.length < 1 || input.cashSessionId.length > 64) {
    throw new Error("Sesi kas belum dibuka.");
  }
  const openSessions = await database.query<{ id: string }>(
    "SELECT id FROM cash_sessions WHERE tenant_id = ? AND id = ? AND branch_id = ? AND cashier_id = ? AND closed_at IS NULL;",
    [input.tenantId, input.cashSessionId, input.branchId, input.userId],
  );
  if (!openSessions[0]) throw new Error("Sesi kas tidak ditemukan atau sudah ditutup. Buka sesi kas baru.");
  const dueAmount = input.dueAmount ?? 0;
  const dueDate = input.dueDate ?? null;
  if (!Number.isSafeInteger(dueAmount) || dueAmount < 0 || dueAmount > totals.grandTotal)
    throw new Error("Sisa tagihan tidak valid.");
  if (dueAmount > 0) {
    if (!customerId) throw new Error("Pilih pelanggan untuk penjualan tempo.");
    const today = new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate < today ||
        !Number.isFinite(Date.parse(dueDate)) || new Date(dueDate).toISOString().slice(0,10)!==dueDate)
      throw new Error("Tanggal jatuh tempo tidak valid atau sudah lewat.");
  }
  const payable = totals.grandTotal - dueAmount;
  const requestedPayments = input.payments ?? (input.paymentMethodId && payable > 0 ? [{
    paymentMethodId: input.paymentMethodId, amount: payable, tendered: input.tendered,
  }] : []);
  if (!Array.isArray(requestedPayments) || (payable > 0 && requestedPayments.length < 1) || (payable === 0 && input.tendered !== 0) || requestedPayments.length > 10) {
    throw new Error("Pilih 1–10 metode pembayaran.");
  }
  const paymentIds = requestedPayments.map(payment => {
    if (typeof payment.paymentMethodId !== "string" || payment.paymentMethodId.length < 1 || payment.paymentMethodId.length > 64) {
      throw new Error("Metode pembayaran tidak valid.");
    }
    positiveInteger(payment.amount, "Nominal pembayaran", 1_000_000_000_000);
    if (!Number.isSafeInteger(payment.tendered) || payment.tendered < payment.amount || payment.tendered > 1_000_000_000_000) {
      throw new Error("Nominal diterima tidak valid atau kurang dari pembayaran.");
    }
    return payment.paymentMethodId;
  });
  if (new Set(paymentIds).size !== paymentIds.length) throw new Error("Metode pembayaran tidak boleh dipilih lebih dari sekali.");
  if (requestedPayments.reduce((sum, payment) => sum + payment.amount, 0) !== payable) {
    throw new Error("Jumlah pembayaran harus sama persis dengan total transaksi.");
  }
  const methods = await database.query<{ id: string; type: "cash" | "transfer" | "qris" | "ewallet" | "card" | "credit"; is_active: number }>(
    `SELECT id, type, is_active FROM payment_methods WHERE tenant_id = ? AND id IN (${paymentIds.map(() => "?").join(",")});`,
    [input.tenantId, ...paymentIds],
  );
  const methodMap = new Map(methods.map(method => [method.id, method]));
  const payments = requestedPayments.map(payment => {
    const method = methodMap.get(payment.paymentMethodId);
    if (!method || method.is_active !== 1 || method.type === "credit") throw new Error("Metode pembayaran tidak aktif atau tidak valid.");
    if (method.type !== "cash" && payment.tendered !== payment.amount) throw new Error("Nominal transfer/non-tunai harus sama dengan nominal pembayaran.");
    return { id: randomUUID(), paymentMethodId: method.id, type: method.type, amount: payment.amount,
      tendered: payment.tendered, reference: payment.reference?.trim() || null, createdAt: new Date().toISOString() };
  });
  const paidTotal = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const tendered = payments.reduce((sum, payment) => sum + payment.tendered, 0);
  const changeAmount = tendered - paidTotal;
  if (input.note != null && typeof input.note !== "string") throw new Error("Catatan transaksi tidak valid.");
  const note = input.note == null ? null : input.note.trim();
  if (note !== null && note.length > 500) throw new Error("Catatan transaksi maksimal 500 karakter.");
  const warehouseRows = await database.query<{ id: string }>(
    "SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? AND is_default = 1 AND status = 'active';",
    [input.tenantId, input.branchId],
  );
  if (!warehouseRows[0]) throw new Error("Gudang utama cabang belum tersedia.");
  const now = new Date().toISOString();
  const saleId = randomUUID();
  const saleInput: LocalSaleCommitInput = {
    tenantId: input.tenantId, saleId, clientTxId,
    branchId: input.branchId,
    warehouseId: warehouseRows[0].id,
    cashierId: input.userId, customerId, cashSessionId: input.cashSessionId, createdAt: now,
    source: "offline", priceTier: totals.priceTier,
    subtotal: totals.subtotal, itemDiscountTotal: totals.itemDiscountTotal,
    transactionDiscount: totals.transactionDiscount, loyaltyPointsRedeemed: requestedPoints, loyaltyDiscount, taxableAmount: totals.taxableAmount,
    taxRateBp: totals.taxRateBp, taxInclusive: totals.taxInclusive, taxAmount: totals.taxAmount,
    shippingFee: totals.shippingFee, grandTotal: totals.grandTotal,
    paidAmount: paidTotal, tenderedAmount: tendered, changeAmount, dueAmount, dueDate: dueAmount ? dueDate : null,
    totalCost: variantIds.reduce((sum, id) => {
      const row = byId.get(id)!;
      const qtyMilli = quantities.get(id)!;
      return sum + toSafeNumber(divRoundHalfUp(BigInt(Number(row.cost_price)) * BigInt(qtyMilli), 1000n));
    }, 0),
    note: note || null,
    items: totals.lines.map(line => {
      const row = byId.get(line.variantId)!;
      const quantityMilli = Math.round(line.quantity * 1000);
      return {
        id: randomUUID(), variantId: line.variantId, productName: row.product_name,
        variantName: row.variant_name, sku: row.sku, quantityMilli,
        unitPrice: line.unitPrice, priceTier: line.priceTier,
        unitCost: Number(row.cost_price), lineSubtotal: line.lineSubtotal,
        discountAmount: line.discountAmount, lineTotal: line.lineTotal,
      };
    }),
    payments,
  };
  const result = input.sourceCartId === undefined ? await commitLocalSale(database,saleInput) :
    await database.transaction(async()=>{
      const cartId=input.sourceCartId;
      if(typeof cartId!=="string"||!cartId||cartId.length>64)throw Error("ID keranjang tidak valid.");
      const source=await database.query<{id:string}>(
        "DELETE FROM suspended_carts WHERE tenant_id=? AND branch_id=? AND id=? RETURNING id",
        [input.tenantId,input.branchId,cartId]);
      if(!source.length)throw Error("Keranjang sudah diproses atau dihapus. Periksa riwayat sebelum menerima pembayaran.");
      const sale=await commitLocalSale(database,saleInput);
      if(sale.duplicate)throw Error("ID transaksi sudah digunakan. Periksa riwayat.");
      await database.query("UPDATE lan_orders SET sale_id=? WHERE tenant_id=? AND branch_id=? AND cart_id=? AND sale_id IS NULL",
        [sale.saleId,input.tenantId,input.branchId,cartId]);
      return sale;
    });
  return {
    saleId: result.saleId, invoiceNumber: result.invoiceNumber, grandTotal: totals.grandTotal,
    paidAmount: paidTotal, changeAmount, duplicate: result.duplicate,
    pointsRedeemed: requestedPoints, loyaltyDiscount,
  };
}

export async function getLocalPosTaxConfig(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<{ allowNegativeStock:boolean; storeName?:string;receiptHeader?:string;receiptFooter?:string;enabled: boolean; rateBp: number; inclusive: boolean; loyalty: { isActive:boolean; pointValue:number; minRedeemPoints:number; maxRedeemBp:number } }> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "pos.access", branchId: input.branchId,
  });
  const rows = await database.query<{ allow_negative_stock:number; store_name:string;receipt_header:string;receipt_footer:string;tax_enabled: number; tax_rate_bp: number; tax_inclusive: number }>(
    "SELECT allow_negative_stock,store_name,receipt_header,receipt_footer,tax_enabled, tax_rate_bp, tax_inclusive FROM store_settings WHERE tenant_id = ?;",
    [input.tenantId],
  );
  const loyaltyRows = await database.query<{is_active:number;point_value:number;min_redeem_points:number;max_redeem_bp:number}>(
    "SELECT is_active,point_value,min_redeem_points,max_redeem_bp FROM loyalty_rules WHERE tenant_id=?;",
    [input.tenantId],
  );
  return {
    allowNegativeStock:rows[0]?.allow_negative_stock===1,
    storeName:rows[0]?.store_name,receiptHeader:rows[0]?.receipt_header,receiptFooter:rows[0]?.receipt_footer,
    enabled: rows[0]?.tax_enabled === 1,
    rateBp: Number(rows[0]?.tax_rate_bp ?? 0),
    inclusive: rows[0]?.tax_inclusive === 1,
    loyalty: {
      isActive: loyaltyRows[0]?.is_active === 1,
      pointValue: Number(loyaltyRows[0]?.point_value ?? 0),
      minRedeemPoints: Number(loyaltyRows[0]?.min_redeem_points ?? 0),
      maxRedeemBp: Number(loyaltyRows[0]?.max_redeem_bp ?? 0),
    },
  };
}
