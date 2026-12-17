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
    if (!purchase[0]) throw new Error("Pesanan pembelian tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "purchases.manage", branchId: purchase[0].branch_id,
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM purchase_payments WHERE tenant_id = ? AND client_tx_id = ?;",
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) return { id: existing[0].id, duplicate: true };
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
