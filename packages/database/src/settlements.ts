import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
import { assertRupiah } from "../../domain/src/money";

export interface LocalSaleReturnInput {
  id: string;
  tenantId: string;
  saleId: string;
  returnNumber: string;
  branchId: string;
  warehouseId: string;
  refundAmount: number;
  refundMethodId?: string | null;
  cashSessionId?: string | null;
  reason: string;
  restock: boolean;
  createdBy: string;
  createdAt: string;
  items: Array<{
    id: string;
    saleItemId: string;
    variantId: string;
    quantityMilli: number;
    refundAmount: number;
  }>;
}

export interface LocalSaleVoidInput {
  branchId?: string;
  tenantId: string;
  saleId: string;
  voidedAt: string;
  voidedBy: string;
  reason: string;
  cashSessionId?: string | null;
}

export interface LocalReceivablePaymentInput {
  id: string;
  tenantId: string;
  receivableId: string;
  paymentMethodId: string;
  clientTxId: string;
  amount: number;
  reference?: string | null;
  paidAt: string;
  createdBy: string;
  cashSessionId?: string | null;
}

export interface LocalLoyaltyInput {
  id: string;
  tenantId: string;
  customerId: string;
  type: "earn" | "redeem" | "expire" | "adjust" | "reverse";
  points: number;
  saleId?: string | null;
  expiresAt?: string | null;
  note?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface LocalLoyaltyRedemptionInput {
  id: string;
  transaction: LocalLoyaltyInput;
  saleId?: string | null;
  valueAmount: number;
}

function assertPositiveInteger(value: number, field: string): void {
  try {
    assertRupiah(value, field);
  } catch {
    throw new Error(`${field} harus berupa bilangan bulat positif.`);
  }
  if (value === 0) throw new Error(`${field} harus berupa bilangan bulat positif.`);
}
function assertNonNegativeInteger(value: number, field: string): void {
  try {
    assertRupiah(value, field);
  } catch {
    throw new Error(`${field} harus berupa bilangan bulat nonnegatif.`);
  }
}

export async function returnLocalSale(
  database: SqliteMigrationAdapter,
  input: LocalSaleReturnInput,
): Promise<{ id: string; duplicate: boolean }> {
  assertNonNegativeInteger(input.refundAmount, "refundAmount");
  if (!input.items.length) throw new Error("Retur penjualan harus memiliki minimal satu item.");
  const itemRefund = input.items.reduce((sum, item) => sum + item.refundAmount, 0);
  if (!Number.isSafeInteger(itemRefund) || itemRefund !== input.refundAmount) {
    throw new Error("Total pengembalian dana tidak cocok dengan rincian item retur.");
  }
  for (const item of input.items) {
    assertPositiveInteger(item.quantityMilli, "quantityMilli");
    assertNonNegativeInteger(item.refundAmount, "refundAmount item");
  }

  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "sales.return", branchId: input.branchId,
    });
    const existing = await database.query<{
      id: string; sale_id: string; branch_id: string; warehouse_id: string;
      refund_amount: number; refund_method_id: string | null; reason: string; restock: number;
    }>(
      `SELECT id, sale_id, branch_id, warehouse_id, refund_amount,
              refund_method_id, reason, restock
       FROM sale_returns WHERE tenant_id = ? AND return_number = ?;`,
      [input.tenantId, input.returnNumber],
    );
    if (existing[0]) {
      const row = existing[0];
      const sameHeader =
        row.sale_id === input.saleId &&
        row.branch_id === input.branchId &&
        row.warehouse_id === input.warehouseId &&
        Number(row.refund_amount) === input.refundAmount &&
        row.refund_method_id === (input.refundMethodId ?? null) &&
        row.reason === input.reason &&
        Number(row.restock) === (input.restock ? 1 : 0);
      const savedItems = await database.query<{
        sale_item_id: string; variant_id: string; quantity_milli: number; refund_amount: number;
      }>(
        `SELECT sale_item_id, variant_id, quantity_milli, refund_amount
         FROM sale_return_items WHERE tenant_id = ? AND sale_return_id = ?
         ORDER BY sale_item_id, variant_id, quantity_milli, refund_amount;`,
        [input.tenantId, row.id],
      );
      const requestedItems = [...input.items]
        .map((item) => ({
          sale_item_id: item.saleItemId,
          variant_id: item.variantId,
          quantity_milli: item.quantityMilli,
          refund_amount: item.refundAmount,
        }))
        .sort((a, b) =>
          a.sale_item_id.localeCompare(b.sale_item_id) ||
          a.variant_id.localeCompare(b.variant_id) ||
          a.quantity_milli - b.quantity_milli ||
          a.refund_amount - b.refund_amount,
        );
      const sameItems = savedItems.length === requestedItems.length &&
        savedItems.every((item, index) => {
          const requested = requestedItems[index];
          return requested !== undefined &&
            item.sale_item_id === requested.sale_item_id &&
            item.variant_id === requested.variant_id &&
            Number(item.quantity_milli) === requested.quantity_milli &&
            Number(item.refund_amount) === requested.refund_amount;
        });
      if (!sameHeader || !sameItems) {
        throw new Error("Nomor retur sudah digunakan untuk data yang berbeda.");
      }
      return { id: row.id, duplicate: true };
    }

    const sale = await database.query<{ status: string; branch_id: string; grand_total: number }>(
      "SELECT status, branch_id, grand_total FROM sales WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.saleId],
    );
    if (!sale[0] || !["completed", "partially_returned"].includes(sale[0].status)) {
      throw new Error("Penjualan tidak ditemukan atau sudah tidak dapat diretur.");
    }
    if (sale[0].branch_id !== input.branchId) {
      throw new Error("Retur harus diproses pada cabang asal penjualan.");
    }

    let refundMethodType: string | null = null;
    if (input.refundAmount > 0 && input.refundMethodId) {
      const methods = await database.query<{ type: string; is_active: number }>(
        "SELECT type, is_active FROM payment_methods WHERE tenant_id = ? AND id = ?;",
        [input.tenantId, input.refundMethodId],
      );
      const method = methods[0];
      if (!method || method.is_active !== 1) {
        throw new Error("Metode pengembalian dana tidak aktif atau tidak ditemukan.");
      }
      refundMethodType = method.type;
      if (method.type === "cash") {
        if (!input.cashSessionId) {
          throw new Error("Pengembalian tunai harus dikaitkan dengan sesi kas yang terbuka.");
        }
        const sessions = await database.query<{ id: string }>(
          `SELECT id FROM cash_sessions
           WHERE tenant_id = ? AND id = ? AND branch_id = ? AND closed_at IS NULL;`,
          [input.tenantId, input.cashSessionId, input.branchId],
        );
        if (!sessions[0]) {
          throw new Error("Sesi kas pengembalian tidak ditemukan, berbeda cabang, atau sudah ditutup.");
        }
      }
    }

    await database.query(
      `INSERT INTO sale_returns (
        id, tenant_id, sale_id, return_number, branch_id, warehouse_id,
        refund_amount, refund_method_id, reason, restock, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.saleId, input.returnNumber, input.branchId,
        input.warehouseId, input.refundAmount, input.refundMethodId ?? null,
        input.reason, input.restock ? 1 : 0, input.createdBy, input.createdAt,
      ],
    );

    if (input.refundAmount > 0 && refundMethodType === "cash" && input.cashSessionId) {
      await database.query(
        `INSERT INTO cash_movements (
          id, tenant_id, cash_session_id, type, amount, reason, created_by, created_at
        ) VALUES (?, ?, ?, 'cash_out', ?, ?, ?, ?) RETURNING id;`,
        [
          `sale-return-refund-${input.id}`, input.tenantId, input.cashSessionId,
          input.refundAmount, `Pengembalian tunai retur ${input.returnNumber}`,
          input.createdBy, input.createdAt,
        ],
      );
    }

    for (const item of input.items) {
      await database.query(
        `INSERT INTO sale_return_items (
          id, tenant_id, sale_return_id, sale_item_id, variant_id,
          quantity_milli, refund_amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [
          item.id, input.tenantId, input.id, item.saleItemId, item.variantId,
          item.quantityMilli, item.refundAmount,
        ],
      );
    }

    // Reverse loyalty points proportionally to cumulative refunds. Each return
    // creates its own immutable ledger event; the final full refund reverses
    // the entire earned amount, subject to the customer's available balance.
    const earnedRows = await database.query<{ customer_id: string; points: number }>(
      `SELECT customer_id, points FROM loyalty_transactions
       WHERE tenant_id = ? AND sale_id = ? AND type = 'earn';`,
      [input.tenantId, input.saleId],
    );
    if (earnedRows[0] && Number(sale[0].grand_total) > 0) {
      const refundedRows = await database.query<{ total: number }>(
        `SELECT COALESCE(SUM(refund_amount), 0) AS total
         FROM sale_returns WHERE tenant_id = ? AND sale_id = ?;`,
        [input.tenantId, input.saleId],
      );
      const cumulativeRefund = Number(refundedRows[0]?.total ?? 0);
      const saleTotal = Number(sale[0].grand_total);
      const earnedPoints = Number(earnedRows[0].points);
      if (![cumulativeRefund, saleTotal, earnedPoints].every(Number.isSafeInteger) ||
          cumulativeRefund < 0 || saleTotal <= 0 || earnedPoints <= 0) {
        throw new Error("Data dasar pengembalian poin tidak valid.");
      }
      const cappedRefund = Math.min(cumulativeRefund, saleTotal);
      const targetReversal = Number(
        (BigInt(earnedPoints) * BigInt(cappedRefund)) / BigInt(saleTotal),
      );
      const reversedRows = await database.query<{ total: number }>(
        `SELECT COALESCE(SUM(-points), 0) AS total
         FROM loyalty_transactions
         WHERE tenant_id = ? AND sale_id = ? AND type = 'reverse';`,
        [input.tenantId, input.saleId],
      );
      const alreadyReversed = Number(reversedRows[0]?.total ?? 0);
      const balances = await database.query<{ points_balance: number }>(
        "SELECT points_balance FROM customers WHERE tenant_id = ? AND id = ?;",
        [input.tenantId, earnedRows[0].customer_id],
      );
      const availablePoints = Number(balances[0]?.points_balance ?? 0);
      const pointsToReverse = Math.min(
        Math.max(0, targetReversal - alreadyReversed),
        availablePoints,
      );
      if (pointsToReverse > 0) {
        await database.query(
          `INSERT INTO loyalty_transactions (
            id, tenant_id, customer_id, type, points, balance_after,
            sale_id, sale_return_id, note, created_by, created_at
          ) VALUES (?, ?, ?, 'reverse', ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
          [
            `loyalty-return-reverse-${input.id}`, input.tenantId,
            earnedRows[0].customer_id, -pointsToReverse,
            availablePoints - pointsToReverse, input.saleId, input.id,
            `Penyesuaian poin dari retur ${input.returnNumber}`,
            input.createdBy, input.createdAt,
          ],
        );
      }
    }
    return { id: input.id, duplicate: false };
  });
}

export async function voidLocalSale(
  database: SqliteMigrationAdapter,
  input: LocalSaleVoidInput,
): Promise<{ saleId: string; duplicate: boolean }> {
  if (!input.reason.trim()) throw new Error("Alasan pembatalan wajib diisi.");
  return database.transaction(async () => {
    const rows = await database.query<{ status: string; branch_id: string }>(
      "SELECT status, branch_id FROM sales WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.saleId],
    );
    if (!rows[0]) throw new Error("Penjualan tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.voidedBy, tenantId: input.tenantId,
      permission: "sales.void", branchId: rows[0].branch_id,
    });
    if (input.branchId && rows[0].branch_id !== input.branchId) throw new Error("Penjualan berbeda cabang.");
    if (rows[0].status === "voided") return { saleId: input.saleId, duplicate: true };
    if (rows[0].status !== "completed") throw new Error("Hanya penjualan selesai tanpa retur yang dapat dibatalkan.");

    const collected = await database.query(
      "SELECT id FROM receivables WHERE tenant_id=? AND sale_id=? AND paid_amount>0",
      [input.tenantId,input.saleId]);
    if (collected.length) throw new Error("Pembayaran piutang sudah tercatat. Pembatalan ditolak.");
    await database.query(
      `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,sale_id,note,created_by,created_at)
       SELECT 'void-redeem-'||lt.id,lt.tenant_id,lt.customer_id,'adjust',-lt.points,c.points_balance-lt.points,
              lt.sale_id,'Pengembalian poin transaksi batal',?,?
       FROM loyalty_transactions lt JOIN customers c ON c.tenant_id=lt.tenant_id AND c.id=lt.customer_id
       WHERE lt.tenant_id=? AND lt.sale_id=? AND lt.type='redeem'`,
      [input.voidedBy,input.voidedAt,input.tenantId,input.saleId]);
    const cashPayments = await database.query<{ total: number }>(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM sale_payments WHERE tenant_id = ? AND sale_id = ? AND type = 'cash';",
      [input.tenantId, input.saleId],
    );
    const cashRefund = Number(cashPayments[0]?.total ?? 0);
    if (!Number.isSafeInteger(cashRefund) || cashRefund < 0) {
      throw new Error("Nominal pengembalian tunai penjualan tidak valid.");
    }
    if (cashRefund > 0) {
      if (!input.cashSessionId) {
        throw new Error("Pembatalan penjualan tunai harus dikaitkan dengan sesi kas yang terbuka.");
      }
      const sessions = await database.query<{ id: string }>(
        `SELECT id FROM cash_sessions
         WHERE tenant_id = ? AND id = ? AND branch_id = ? AND closed_at IS NULL;`,
        [input.tenantId, input.cashSessionId, rows[0].branch_id],
      );
      if (!sessions[0]) {
        throw new Error("Sesi kas pengembalian void tidak ditemukan, berbeda cabang, atau sudah ditutup.");
      }
    }

    const earnedPoints = await database.query<{ id: string; customer_id: string; points: number }>(
      `SELECT id, customer_id, points FROM loyalty_transactions
       WHERE tenant_id = ? AND sale_id = ? AND type = 'earn';`,
      [input.tenantId, input.saleId],
    );
    if (earnedPoints[0]) {
      const alreadyReversed = await database.query<{ id: string }>(
        `SELECT id FROM loyalty_transactions
         WHERE tenant_id = ? AND sale_id = ? AND type = 'reverse';`,
        [input.tenantId, input.saleId],
      );
      if (!alreadyReversed[0]) {
        const balances = await database.query<{ points_balance: number }>(
          "SELECT points_balance FROM customers WHERE tenant_id = ? AND id = ?;",
          [input.tenantId, earnedPoints[0].customer_id],
        );
        const availablePoints = Number(balances[0]?.points_balance ?? 0);
        if (availablePoints < Number(earnedPoints[0].points)) throw new Error("Poin dari penjualan ini sudah digunakan.");
        const pointsToReverse = Number(earnedPoints[0].points);
        if (pointsToReverse > 0) {
          await database.query(
            `INSERT INTO loyalty_transactions (
              id, tenant_id, customer_id, type, points, balance_after,
              sale_id, note, created_by, created_at
            ) VALUES (?, ?, ?, 'reverse', ?, ?, ?, ?, ?, ?) RETURNING id;`,
            [
              `loyalty-reverse-${input.saleId}`, input.tenantId,
              earnedPoints[0].customer_id, -pointsToReverse,
              availablePoints - pointsToReverse, input.saleId,
              `Pembalikan poin dari penjualan void ${input.saleId}`,
              input.voidedBy, input.voidedAt,
            ],
          );
        }
      }
    }

    await database.query(
      `UPDATE sales SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?
       WHERE tenant_id = ? AND id = ? RETURNING id;`,
      [input.voidedAt, input.voidedBy, input.reason.trim(), input.tenantId, input.saleId],
    );
    await database.query(
      `UPDATE customers SET total_spent=MAX(0,total_spent-(SELECT grand_total FROM sales WHERE tenant_id=? AND id=?)),updated_at=?
       WHERE tenant_id=? AND id=(SELECT customer_id FROM sales WHERE tenant_id=? AND id=?)`,
      [input.tenantId,input.saleId,input.voidedAt,input.tenantId,input.tenantId,input.saleId]);
    if (cashRefund > 0 && input.cashSessionId) {
      await database.query(
        `INSERT INTO cash_movements (
          id, tenant_id, cash_session_id, type, amount, reason, created_by, created_at
        ) VALUES (?, ?, ?, 'cash_out', ?, ?, ?, ?) RETURNING id;`,
        [
          `sale-void-refund-${input.saleId}`, input.tenantId, input.cashSessionId,
          cashRefund, `Pengembalian tunai pembatalan penjualan ${input.saleId}`,
          input.voidedBy, input.voidedAt,
        ],
      );
    }
    return { saleId: input.saleId, duplicate: false };
  });
}

export async function collectLocalReceivable(
  database: SqliteMigrationAdapter,
  input: LocalReceivablePaymentInput,
): Promise<{ id: string; duplicate: boolean }> {
  assertPositiveInteger(input.amount, "amount");
  return database.transaction(async () => {
    const receivable = await database.query<{ branch_id: string }>(
      "SELECT branch_id FROM active_receivables WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.receivableId],
    );
    if (!receivable[0]) throw new Error("Piutang tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "receivables.manage", branchId: receivable[0].branch_id,
    });
    const existing = await database.query<{
      id: string; receivable_id: string; payment_method_id: string; amount: number;
      reference: string | null; created_by: string;
    }>(
      `SELECT id, receivable_id, payment_method_id, amount, reference, created_by
       FROM receivable_payments WHERE tenant_id = ? AND client_tx_id = ?;`,
      [input.tenantId, input.clientTxId],
    );
    if (existing[0]) {
      const row = existing[0];
      if (row.receivable_id !== input.receivableId || row.payment_method_id !== input.paymentMethodId ||
          Number(row.amount) !== input.amount || row.reference !== (input.reference ?? null) ||
          row.created_by !== input.createdBy) {
        throw new Error("ID transaksi pembayaran piutang sudah digunakan untuk data yang berbeda.");
      }
      return { id: row.id, duplicate: true };
    }

    const methods = await database.query<{type:string;is_active:number}>(
      "SELECT type,is_active FROM payment_methods WHERE tenant_id=? AND id=? LIMIT 1;",
      [input.tenantId,input.paymentMethodId],
    );
    const method=methods[0];
    if(!method||method.is_active!==1||method.type==="credit")throw new Error("Metode pembayaran piutang tidak aktif atau tidak valid.");
    if(method.type==="cash"){
      if(!input.cashSessionId)throw new Error("Penerimaan piutang tunai harus menggunakan sesi kas yang terbuka.");
      await assertLocalAuthorization(database,{
        userId:input.createdBy,tenantId:input.tenantId,permission:"cash.manage",branchId:receivable[0].branch_id,
      });
      const sessions=await database.query<{id:string}>(
        "SELECT id FROM cash_sessions WHERE tenant_id=? AND id=? AND branch_id=? AND closed_at IS NULL LIMIT 1;",
        [input.tenantId,input.cashSessionId,receivable[0].branch_id],
      );
      if(!sessions[0])throw new Error("Sesi kas penerimaan piutang tidak ditemukan atau sudah ditutup.");
      await database.query(
        `INSERT INTO cash_movements(id,tenant_id,cash_session_id,type,amount,reason,created_by,created_at)
         VALUES(?,?,?,'cash_in',?,?,?,?) RETURNING id;`,
        [`receivable-cash-${input.id}`,input.tenantId,input.cashSessionId,input.amount,
         "Penerimaan piutang "+input.receivableId,input.createdBy,input.paidAt],
      );
    }
    await database.query(
      `INSERT INTO receivable_payments (
        id, tenant_id, receivable_id, payment_method_id, client_tx_id,
        amount, reference, paid_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.receivableId, input.paymentMethodId,
        input.clientTxId, input.amount, input.reference ?? null,
        input.paidAt, input.createdBy,
      ],
    );
    return { id: input.id, duplicate: false };
  });
}

export async function recordLocalLoyaltyTransaction(
  database: SqliteMigrationAdapter,
  input: LocalLoyaltyInput,
): Promise<{ id: string; duplicate: boolean }> {
  if (!Number.isSafeInteger(input.points) || input.points === 0) {
    throw new Error("Jumlah poin harus bilangan bulat dan tidak boleh nol.");
  }
  if (input.type === "earn" && input.points < 0) throw new Error("Poin perolehan harus positif.");
  if (input.type === "redeem" && input.points > 0) throw new Error("Poin penukaran harus negatif.");
  if (input.type === "expire" && input.points > 0) throw new Error("Poin kedaluwarsa harus negatif.");

  return database.transaction(async () => {
    if (!input.createdBy) throw new Error("Pengguna pencatat poin wajib ditentukan.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId, permission: "loyalty.manage",
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM loyalty_transactions WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.id],
    );
    if (existing[0]) return { id: input.id, duplicate: true };

    const customer = await database.query<{ points_balance: number }>(
      "SELECT points_balance FROM customers WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;",
      [input.tenantId, input.customerId],
    );
    if (!customer[0]) throw new Error("Pelanggan tidak ditemukan atau sudah diarsipkan.");
    const balanceAfter = Number(customer[0].points_balance) + input.points;
    if (!Number.isSafeInteger(balanceAfter) || balanceAfter < 0) {
      throw new Error("Saldo poin pelanggan tidak mencukupi.");
    }

    await database.query(
      `INSERT INTO loyalty_transactions (
        id, tenant_id, customer_id, type, points, balance_after,
        sale_id, expires_at, note, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, input.tenantId, input.customerId, input.type, input.points,
        balanceAfter, input.saleId ?? null, input.expiresAt ?? null,
        input.note ?? null, input.createdBy ?? null, input.createdAt,
      ],
    );
    return { id: input.id, duplicate: false };
  });
}

export async function redeemLocalLoyalty(
  database: SqliteMigrationAdapter,
  input: LocalLoyaltyRedemptionInput,
): Promise<{ id: string; duplicate: boolean }> {
  assertPositiveInteger(input.valueAmount, "valueAmount");
  if (input.transaction.type !== "redeem" || input.transaction.points >= 0) {
    throw new Error("Transaksi penukaran harus menggunakan poin negatif.");
  }
  return database.transaction(async () => {
    if (!input.transaction.createdBy) throw new Error("Pengguna pencatat poin wajib ditentukan.");
    await assertLocalAuthorization(database, {
      userId: input.transaction.createdBy, tenantId: input.transaction.tenantId,
      permission: "loyalty.manage",
    });
    const existing = await database.query<{ id: string }>(
      "SELECT id FROM loyalty_redemptions WHERE tenant_id = ? AND id = ?;",
      [input.transaction.tenantId, input.id],
    );
    if (existing[0]) return { id: input.id, duplicate: true };

    const pointInput = input.transaction;
    const existingTransaction = await database.query<{ id: string }>(
      "SELECT id FROM loyalty_transactions WHERE tenant_id = ? AND id = ?;",
      [pointInput.tenantId, pointInput.id],
    );
    if (existingTransaction[0]) throw new Error("Transaksi poin sudah digunakan oleh penukaran lain.");
    const customer = await database.query<{ points_balance: number }>(
      "SELECT points_balance FROM customers WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;",
      [pointInput.tenantId, pointInput.customerId],
    );
    if (!customer[0]) throw new Error("Pelanggan tidak ditemukan atau sudah diarsipkan.");
    const balanceAfter = Number(customer[0].points_balance) + pointInput.points;
    if (!Number.isSafeInteger(balanceAfter) || balanceAfter < 0) {
      throw new Error("Saldo poin pelanggan tidak mencukupi.");
    }
    await database.query(
      `INSERT INTO loyalty_transactions (
        id, tenant_id, customer_id, type, points, balance_after,
        sale_id, expires_at, note, created_by, created_at
      ) VALUES (?, ?, ?, 'redeem', ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        pointInput.id, pointInput.tenantId, pointInput.customerId,
        pointInput.points, balanceAfter, pointInput.saleId ?? null,
        pointInput.expiresAt ?? null, pointInput.note ?? null,
        pointInput.createdBy ?? null, pointInput.createdAt,
      ],
    );
    await database.query(
      `INSERT INTO loyalty_redemptions (
        id, tenant_id, customer_id, sale_id, loyalty_transaction_id,
        points, value_amount, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [
        input.id, pointInput.tenantId, pointInput.customerId,
        input.saleId ?? pointInput.saleId ?? null, pointInput.id,
        Math.abs(pointInput.points), input.valueAmount, pointInput.createdAt,
      ],
    );
    return { id: input.id, duplicate: false };
  });
}
