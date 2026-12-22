import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
import { assertRupiah, divRoundHalfUp, toSafeNumber } from "../../domain/src/money";

export interface PurchaseOrderItemInput {
  id: string;
  variantId: string;
  quantityMilli: number;
  unitCost: number;
  discountAmount: number;
  lineTotal: number;
}

export interface PurchaseOrderInput {
  id: string;
  tenantId: string;
  supplierId: string;
  branchId: string;
  warehouseId: string;
  clientTxId: string;
  poNumber: string;
  orderDate: string;
  dueDate?: string | null;
  createdAt: string;
  createdBy: string;
  note?: string | null;
  subtotal: number;
  discountAmount: number;
  additionalCost: number;
  taxAmount: number;
  grandTotal: number;
  items: PurchaseOrderItemInput[];
  receiveImmediately?: boolean;
}

export interface PurchaseReceiptInput {
  id: string;
  tenantId: string;
  purchaseId: string;
  clientTxId: string;
  receivedAt: string;
  receivedBy: string;
  note?: string | null;
  items: Array<{
    id: string;
    purchaseItemId: string;
    quantityMilli: number;
    unitCost: number;
  }>;
}

export interface SupplierPaymentInput {
  id: string;
  tenantId: string;
  branchId?: string;
  cashSessionId?: string | null;
  purchaseId: string;
  paymentMethodId: string;
  clientTxId: string;
  amount: number;
  paidAt: string;
  reference?: string | null;
  createdBy: string;
}

export interface PurchaseReturnInput {
  id: string;
  tenantId: string;
  purchaseId: string;
  clientTxId: string;
  returnNumber: string;
  warehouseId: string;
  totalAmount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
  items: Array<{
    id: string;
    purchaseItemId: string;
    variantId: string;
    quantityMilli: number;
    amount: number;
  }>;
}

export interface LocalWorkflowResult {
  id: string;
  duplicate: boolean;
}

function assertInteger(value: number, field: string, allowZero = true): void {
  if (!Number.isSafeInteger(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new Error(`${field} harus berupa bilangan bulat ${allowZero ? "nonnegatif" : "positif"}.`);
  }
}

function assertMoney(value: number, field: string, allowZero = true): void {
  try {
    assertRupiah(value, field);
  } catch {
    throw new Error(`${field} harus berupa bilangan Rupiah bulat ${allowZero ? "nonnegatif" : "positif"}.`);
  }
  if (!allowZero && value === 0) {
    throw new Error(`${field} harus berupa bilangan Rupiah bulat positif.`);
  }
}

async function assertPurchaseLocation(
  database: SqliteMigrationAdapter,
  tenantId: string,
  branchId: string,
  warehouseId: string,
): Promise<void> {
  const rows = await database.query<{ id: string }>(
    "SELECT id FROM warehouses WHERE tenant_id = ? AND id = ? AND branch_id = ?;",
    [tenantId, warehouseId, branchId],
  );
  if (!rows[0]) throw new Error("Gudang pembelian tidak sesuai dengan cabang.");
}

export async function createLocalPurchaseOrder(
  database: SqliteMigrationAdapter,
  input: PurchaseOrderInput,
): Promise<LocalWorkflowResult> {
  for (const [field, value] of Object.entries({
    subtotal: input.subtotal,
    discountAmount: input.discountAmount,
    additionalCost: input.additionalCost,
    taxAmount: input.taxAmount,
    grandTotal: input.grandTotal,
  })) assertMoney(value, field);
  if (input.items.length === 0) throw new Error("Pesanan pembelian harus memiliki minimal satu item.");
  for (const item of input.items) {
    assertInteger(item.quantityMilli, "quantityMilli", false);
    assertMoney(item.unitCost, "unitCost");
    assertMoney(item.discountAmount, "discountAmount");
    assertMoney(item.lineTotal, "lineTotal");
  }

  const grossItems = input.items.reduce((sum, item) => sum + toSafeNumber(
    divRoundHalfUp(BigInt(item.unitCost) * BigInt(item.quantityMilli), 1000n),
  ), 0);
  const itemDiscounts = input.items.reduce((sum, item) => sum + item.discountAmount, 0);
  if (!Number.isSafeInteger(grossItems) || !Number.isSafeInteger(itemDiscounts) ||
      grossItems !== input.subtotal || input.discountAmount > input.subtotal ||
      itemDiscounts > input.discountAmount) {
    throw new Error("Subtotal atau diskon pembelian tidak cocok dengan rincian item.");
  }
  const expectedGrandTotal = input.subtotal - input.discountAmount + input.additionalCost + input.taxAmount;
  if (!Number.isSafeInteger(expectedGrandTotal) || input.grandTotal !== expectedGrandTotal) {
    throw new Error("Total pesanan pembelian tidak konsisten.");
  }
  for (const item of input.items) {
    assertInteger(item.quantityMilli, "quantityMilli", false);
    assertMoney(item.unitCost, "unitCost");
    assertMoney(item.discountAmount, "discountAmount");
    assertMoney(item.lineTotal, "lineTotal");
    const gross = toSafeNumber(
      divRoundHalfUp(BigInt(item.unitCost) * BigInt(item.quantityMilli), 1000n),
    );
    if (item.lineTotal !== gross - item.discountAmount) {
      throw new Error("Nilai item pembelian tidak cocok dengan kuantitas dan harga modal.");
    }
  }

  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "purchases.manage", branchId: input.branchId,
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM purchases WHERE tenant_id = ? AND client_tx_id = ?;",
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) return { id: existing[0].id, duplicate: true };

    const supplier = await database.query<{ id: string }>(
      "SELECT id FROM suppliers WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;",
      [input.tenantId, input.supplierId],
    );
    if (!supplier[0]) throw new Error("Supplier tidak ditemukan atau sudah diarsipkan.");
    await assertPurchaseLocation(database, input.tenantId, input.branchId, input.warehouseId);

    await database.query(
      `INSERT INTO purchases (
        id, tenant_id, supplier_id, branch_id, warehouse_id, client_tx_id,
        po_number, status, order_date, due_date, subtotal, discount_amount,
        additional_cost, tax_amount, grand_total, note, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ordered', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.supplierId, input.branchId, input.warehouseId,
        input.clientTxId, input.poNumber, input.orderDate, input.dueDate ?? null,
        input.subtotal, input.discountAmount, input.additionalCost, input.taxAmount,
        input.grandTotal, input.note ?? null, input.createdBy, input.createdAt, input.createdAt,
      ],
    );

    for (const item of input.items) {
      await database.query(
        `INSERT INTO purchase_items (
          id, tenant_id, purchase_id, variant_id, quantity_milli,
          unit_cost, discount_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          item.id, input.tenantId, input.id, item.variantId, item.quantityMilli,
          item.unitCost, item.discountAmount, item.lineTotal,
        ],
      );
    }
    // A retail purchase of goods already delivered must update the order and
    // stock in one SQLite transaction. A receipt failure rolls everything back.
    if (input.receiveImmediately) {
      const receipt = await receiveLocalPurchase(database, {
        id: crypto.randomUUID(), tenantId: input.tenantId, purchaseId: input.id,
        clientTxId: input.clientTxId, receivedAt: input.createdAt, receivedBy: input.createdBy,
        note: "Penerimaan langsung dari pembelian",
        items: input.items.map(item => ({
          id: crypto.randomUUID(), purchaseItemId: item.id,
          quantityMilli: item.quantityMilli, unitCost: item.unitCost,
        })),
      });
      if (receipt.duplicate) throw new Error("ID penerimaan pembelian sudah digunakan.");
    }
    return { id: input.id, duplicate: false };
  });
}

export async function receiveLocalPurchase(
  database: SqliteMigrationAdapter,
  input: PurchaseReceiptInput,
): Promise<LocalWorkflowResult> {
  if (input.items.length === 0) throw new Error("Penerimaan harus memiliki minimal satu item.");
  for (const item of input.items) {
    assertInteger(item.quantityMilli, "quantityMilli", false);
    assertMoney(item.unitCost, "unitCost");
  }

  return database.transaction(async () => {
    const purchase = await database.query<{ status: string; branch_id: string }>(
      "SELECT status, branch_id FROM purchases WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.purchaseId],
    );
    if (!purchase[0]) throw new Error("Pesanan tidak ditemukan atau sudah tidak dapat menerima barang.");
    await assertLocalAuthorization(database, {
      userId: input.receivedBy, tenantId: input.tenantId,
      permission: "purchases.manage", branchId: purchase[0].branch_id,
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM purchase_receipts WHERE tenant_id = ? AND client_tx_id = ?;",
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) return { id: existing[0].id, duplicate: true };

    if (!["ordered", "partially_received"].includes(purchase[0].status)) {
      throw new Error("Pesanan tidak ditemukan atau sudah tidak dapat menerima barang.");
    }

    await database.query(
      `INSERT INTO purchase_receipts (
        id, tenant_id, purchase_id, client_tx_id, received_at, received_by, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [input.id, input.tenantId, input.purchaseId, input.clientTxId, input.receivedAt, input.receivedBy, input.note ?? null],
    );
    for (const item of input.items) {
      await database.query(
        `INSERT INTO purchase_receipt_items (
          id, tenant_id, receipt_id, purchase_item_id, quantity_milli, unit_cost
        ) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;`,
        [item.id, input.tenantId, input.id, item.purchaseItemId, item.quantityMilli, item.unitCost],
      );
    }
    return { id: input.id, duplicate: false };
  });
}

export async function payLocalSupplier(
  database: SqliteMigrationAdapter,
  input: SupplierPaymentInput,
): Promise<LocalWorkflowResult> {
  assertMoney(input.amount, "amount", false);
  return database.transaction(async () => {
    const purchase = await database.query<{ branch_id: string }>(
      "SELECT branch_id FROM purchases WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.purchaseId],
    );
    if (!purchase[0] || (input.branchId && purchase[0].branch_id!==input.branchId)) throw new Error("Pesanan pembelian tidak ditemukan di cabang ini.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "purchases.manage", branchId: purchase[0].branch_id,
    });
    const existing = await database.query<{id:string;purchase_id:string;payment_method_id:string;amount:number;reference:string|null;created_by:string;cash_session_id:string|null}>(
      `SELECT p.id,p.purchase_id,p.payment_method_id,p.amount,p.reference,p.created_by,m.cash_session_id
       FROM purchase_payments p LEFT JOIN cash_movements m ON m.tenant_id=p.tenant_id AND m.id='supplier-cash-'||p.id
       WHERE p.tenant_id=? AND p.client_tx_id=?`,[input.tenantId,input.clientTxId]);
    if(existing[0]){
      const e=existing[0];
      if(e.purchase_id!==input.purchaseId||e.payment_method_id!==input.paymentMethodId||e.amount!==input.amount||
         e.reference!==(input.reference??null)||e.created_by!==input.createdBy||e.cash_session_id!==(input.cashSessionId??null))
        throw new Error("ID pembayaran supplier sudah digunakan untuk data yang berbeda.");
      return {id:e.id,duplicate:true};
    }
    if(input.cashSessionId){
      const [method]=await database.query<{type:string;is_active:number}>("SELECT type,is_active FROM payment_methods WHERE tenant_id=? AND id=?",[input.tenantId,input.paymentMethodId]);
      if(method?.type!=="cash"||method.is_active!==1)throw new Error("Kas laci hanya dapat digunakan untuk metode tunai aktif.");
      await assertLocalAuthorization(database,{userId:input.createdBy,tenantId:input.tenantId,branchId:purchase[0].branch_id,permission:"cash.manage"});
      const [session]=await database.query<{id:string}>(
        "SELECT id FROM cash_sessions WHERE tenant_id=? AND id=? AND branch_id=? AND cashier_id=? AND closed_at IS NULL",
        [input.tenantId,input.cashSessionId,purchase[0].branch_id,input.createdBy]);
      if(!session)throw new Error("Sesi kas aktif milik pengguna pada cabang pembelian tidak ditemukan.");
      await database.query(
        `INSERT INTO cash_movements(id,tenant_id,cash_session_id,type,amount,reason,created_by,created_at)
         VALUES(?,?,?,'cash_out',?,?,?,?)`,
        ['supplier-cash-'+input.id,input.tenantId,input.cashSessionId,input.amount,'Pembayaran supplier '+input.purchaseId,input.createdBy,input.paidAt]);
    }
    await database.query(
      `INSERT INTO purchase_payments (
        id, tenant_id, purchase_id, payment_method_id, client_tx_id,
        amount, paid_at, reference, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.purchaseId, input.paymentMethodId,
        input.clientTxId, input.amount, input.paidAt, input.reference ?? null, input.createdBy,
      ],
    );
    return { id: input.id, duplicate: false };
  });
}

export async function returnLocalPurchase(
  database: SqliteMigrationAdapter,
  input: PurchaseReturnInput,
): Promise<LocalWorkflowResult> {
  assertMoney(input.totalAmount, "totalAmount");
  if (input.items.length === 0) throw new Error("Retur pembelian harus memiliki minimal satu item.");
  const itemAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isSafeInteger(itemAmount) || itemAmount !== input.totalAmount) throw new Error("Total retur tidak cocok dengan rincian item.");
  for (const item of input.items) {
    assertInteger(item.quantityMilli, "quantityMilli", false);
    assertMoney(item.amount, "amount");
  }

  return database.transaction(async () => {
    const purchase = await database.query<{ branch_id: string }>(
      "SELECT branch_id FROM purchases WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.purchaseId],
    );
    if (!purchase[0]) throw new Error("Pesanan pembelian tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "purchases.manage", branchId: purchase[0].branch_id,
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM purchase_returns WHERE tenant_id = ? AND client_tx_id = ?;",
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) return { id: existing[0].id, duplicate: true };
    await database.query(
      `INSERT INTO purchase_returns (
        id, tenant_id, purchase_id, client_tx_id, return_number,
        warehouse_id, total_amount, reason, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.purchaseId, input.clientTxId,
        input.returnNumber, input.warehouseId, input.totalAmount,
        input.reason, input.createdBy, input.createdAt,
      ],
    );
    for (const item of input.items) {
      await database.query(
        `INSERT INTO purchase_return_items (
          id, tenant_id, purchase_return_id, purchase_item_id,
          variant_id, quantity_milli, amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          item.id, input.tenantId, input.id, item.purchaseItemId,
          item.variantId, item.quantityMilli, item.amount,
        ],
      );
    }
    return { id: input.id, duplicate: false };
  });
}


export interface LocalSupplierRow {
  id: string; name: string; contactName: string | null; phone: string | null;
  email: string | null; address: string | null; paymentTermDays: number; note: string | null;
}
export interface LocalPurchaseRow {
  id: string; poNumber: string; supplierId: string; supplierName: string;
  status: string; orderDate: string; dueDate: string | null; grandTotal: number;
  paidAmount: number; returnedAmount: number; paymentStatus: string; itemCount: number; orderedQuantityMilli: number; receivedQuantityMilli: number;
}
export interface LocalPurchaseDetail extends LocalPurchaseRow {
  branchId: string; warehouseId: string; note: string | null;
  items: Array<{
    id: string; variantId: string; productName: string; variantName: string;
    sku: string; unitName: string | null; quantityMilli: number;
    receivedQuantityMilli: number; returnedQuantityMilli: number; unitCost: number; discountAmount: number; lineTotal: number;
  }>;
}

export async function listLocalSuppliers(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string },
): Promise<LocalSupplierRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "purchases.view",
  });
  const rows = await database.query<{
    id: string; name: string; contact_name: string | null; phone: string | null;
    email: string | null; address: string | null; payment_term_days: number; note: string | null;
  }>(
    `SELECT id, name, contact_name, phone, email, address, payment_term_days, note
     FROM suppliers WHERE tenant_id = ? AND deleted_at IS NULL
     ORDER BY name COLLATE NOCASE LIMIT 1000;`,
    [input.tenantId],
  );
  return rows.map(row => ({
    id: row.id, name: row.name, contactName: row.contact_name, phone: row.phone,
    email: row.email, address: row.address, paymentTermDays: Number(row.payment_term_days), note: row.note,
  }));
}

export async function saveLocalSupplier(
  database: SqliteMigrationAdapter,
  input: {
    id: string; tenantId: string; userId: string; name: string;
    contactName?: string | null; phone?: string | null; email?: string | null;
    address?: string | null; paymentTermDays: number; note?: string | null; updatedAt: string;
  },
): Promise<{ id: string; created: boolean }> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 120) throw new Error("Nama supplier harus 1–120 karakter.");
  if (!Number.isSafeInteger(input.paymentTermDays) || input.paymentTermDays < 0 || input.paymentTermDays > 365) {
    throw new Error("Tempo pembayaran harus 0–365 hari.");
  }
  for (const [label, value, max] of [
    ["Nama kontak", input.contactName, 120], ["Nomor telepon", input.phone, 40],
    ["Email", input.email, 160], ["Alamat", input.address, 500], ["Catatan", input.note, 500],
  ] as const) {
    if (value != null && value.length > max) throw new Error(label + " terlalu panjang.");
  }
  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.userId, tenantId: input.tenantId, permission: "purchases.manage",
    });
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      throw new Error("Format email supplier tidak valid.");
    }
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM suppliers WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;",
      [input.tenantId, input.id],
    );
    if (existing[0]) {
      await database.query(
        `UPDATE suppliers SET name = ?, contact_name = ?, phone = ?, email = ?,
          address = ?, payment_term_days = ?, note = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?;`,
        [name, input.contactName ?? null, input.phone ?? null, input.email ?? null,
          input.address ?? null, input.paymentTermDays, input.note ?? null,
          input.updatedAt, input.tenantId, input.id],
      );
      return { id: input.id, created: false };
    }
    await database.query(
      `INSERT INTO suppliers (id, tenant_id, name, contact_name, phone, email,
        address, payment_term_days, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [input.id, input.tenantId, name, input.contactName ?? null, input.phone ?? null,
        input.email ?? null, input.address ?? null, input.paymentTermDays,
        input.note ?? null, input.updatedAt, input.updatedAt],
    );
    return { id: input.id, created: true };
  });
}

export async function archiveLocalSupplier(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; supplierId: string; archivedAt: string },
): Promise<void> {
  await database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.userId, tenantId: input.tenantId, permission: "purchases.manage",
    });
    const result = await database.query<{ id: string }>(
      `UPDATE suppliers SET deleted_at = ?, updated_at = ?
       WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL RETURNING id;`,
      [input.archivedAt, input.archivedAt, input.tenantId, input.supplierId],
    );
    if (!result[0]) throw new Error("Supplier tidak ditemukan atau sudah diarsipkan.");
  });
}

export async function listLocalPurchases(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<LocalPurchaseRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "purchases.view", branchId: input.branchId,
  });
  const rows = await database.query<{
    id: string; po_number: string; supplier_id: string; supplier_name: string;
    status: string; order_date: string; due_date: string | null; grand_total: number;
    paid_amount: number; returned_amount: number; payment_status: string; item_count: number; ordered_quantity_milli: number; received_quantity_milli: number;
  }>(
    `SELECT p.id, p.po_number, p.supplier_id, s.name AS supplier_name, p.status,
       p.order_date, p.due_date, p.grand_total, p.paid_amount, p.returned_amount,
       p.payment_status, COUNT(pi.id) AS item_count, COALESCE(SUM(pi.quantity_milli),0) AS ordered_quantity_milli,
       COALESCE(SUM(pi.received_quantity_milli),0) AS received_quantity_milli
     FROM purchases p JOIN suppliers s ON s.tenant_id = p.tenant_id AND s.id = p.supplier_id
     LEFT JOIN purchase_items pi ON pi.tenant_id = p.tenant_id AND pi.purchase_id = p.id
     WHERE p.tenant_id = ? AND p.branch_id = ?
     GROUP BY p.id ORDER BY p.created_at DESC LIMIT 500;`,
    [input.tenantId, input.branchId],
  );
  return rows.map(row => ({
    id: row.id, poNumber: row.po_number, supplierId: row.supplier_id,
    supplierName: row.supplier_name, status: row.status, orderDate: row.order_date,
    dueDate: row.due_date, grandTotal: Number(row.grand_total),
    paidAmount: Number(row.paid_amount), returnedAmount: Number(row.returned_amount),
    paymentStatus: row.payment_status, itemCount: Number(row.item_count),
    orderedQuantityMilli: Number(row.ordered_quantity_milli), receivedQuantityMilli: Number(row.received_quantity_milli),
  }));
}

export async function getLocalPurchase(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; purchaseId: string },
): Promise<LocalPurchaseDetail | null> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "purchases.view", branchId: input.branchId,
  });
  const rows = await database.query<{
    id: string; po_number: string; supplier_id: string; supplier_name: string;
    status: string; order_date: string; due_date: string | null; grand_total: number;
    paid_amount: number; returned_amount: number; payment_status: string;
    item_count: number; ordered_quantity_milli: number; received_quantity_milli: number; branch_id: string; warehouse_id: string; note: string | null;
  }>(
    `SELECT p.id, p.po_number, p.supplier_id, s.name AS supplier_name, p.status,
       p.order_date, p.due_date, p.grand_total, p.paid_amount, p.returned_amount,
       p.payment_status, p.branch_id, p.warehouse_id, p.note,
       COUNT(pi.id) AS item_count, COALESCE(SUM(pi.quantity_milli),0) AS ordered_quantity_milli,
       COALESCE(SUM(pi.received_quantity_milli),0) AS received_quantity_milli
     FROM purchases p JOIN suppliers s ON s.tenant_id = p.tenant_id AND s.id = p.supplier_id
     LEFT JOIN purchase_items pi ON pi.tenant_id = p.tenant_id AND pi.purchase_id = p.id
     WHERE p.tenant_id = ? AND p.branch_id = ? AND p.id = ?
     GROUP BY p.id LIMIT 1;`,
    [input.tenantId, input.branchId, input.purchaseId],
  );
  const row = rows[0];
  if (!row) return null;
  const items = await database.query<{
    id: string; variant_id: string; product_name: string; variant_name: string;
    sku: string; unit_name: string | null; quantity_milli: number;
    received_quantity_milli: number; returned_quantity_milli: number; unit_cost: number; discount_amount: number; line_total: number;
  }>(
    `SELECT pi.id, pi.variant_id, p.name AS product_name, pv.name AS variant_name,
       pv.sku, u.name AS unit_name, pi.quantity_milli, pi.received_quantity_milli,
       COALESCE((SELECT SUM(pri.quantity_milli) FROM purchase_return_items pri
         JOIN purchase_returns pr ON pr.tenant_id = pri.tenant_id AND pr.id = pri.purchase_return_id
         WHERE pri.tenant_id = pi.tenant_id AND pri.purchase_item_id = pi.id), 0) AS returned_quantity_milli,
       pi.unit_cost, pi.discount_amount, pi.line_total
     FROM purchase_items pi
     JOIN product_variants pv ON pv.tenant_id = pi.tenant_id AND pv.id = pi.variant_id
     JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
     LEFT JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.unit_id
     WHERE pi.tenant_id = ? AND pi.purchase_id = ? ORDER BY pi.id;`,
    [input.tenantId, input.purchaseId],
  );
  return {
    id: row.id, poNumber: row.po_number, supplierId: row.supplier_id,
    supplierName: row.supplier_name, status: row.status, orderDate: row.order_date,
    dueDate: row.due_date, grandTotal: Number(row.grand_total),
    paidAmount: Number(row.paid_amount), returnedAmount: Number(row.returned_amount),
    paymentStatus: row.payment_status, itemCount: Number(row.item_count),
    orderedQuantityMilli: Number(row.ordered_quantity_milli), receivedQuantityMilli: Number(row.received_quantity_milli),
    branchId: row.branch_id, warehouseId: row.warehouse_id, note: row.note,
    items: items.map(item => ({
      id: item.id, variantId: item.variant_id, productName: item.product_name,
      variantName: item.variant_name, sku: item.sku, unitName: item.unit_name,
      quantityMilli: Number(item.quantity_milli), receivedQuantityMilli: Number(item.received_quantity_milli),
      returnedQuantityMilli: Number(item.returned_quantity_milli), unitCost: Number(item.unit_cost), discountAmount: Number(item.discount_amount),
      lineTotal: Number(item.line_total),
    })),
  };
}
