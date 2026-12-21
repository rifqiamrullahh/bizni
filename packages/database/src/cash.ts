import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
import { assertRupiah } from "../../domain/src/money";

export interface OpenCashSessionInput {
  id: string;
  tenantId: string;
  branchId: string;
  cashierId: string;
  openedAt: string;
  openingCash: number;
  note?: string | null;
}

export interface CashMovementInput {
  id: string;
  tenantId: string;
  cashSessionId: string;
  type: "cash_in" | "cash_out" | "expense";
  amount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface CloseCashSessionInput {
  tenantId: string;
  cashSessionId: string;
  closedAt: string;
  closedBy: string;
  countedCash: number;
  note?: string | null;
}

export interface CashSessionResult {
  id: string;
  expectedCash?: number;
  duplicate: boolean;
}

function assertMoney(value: number, field: string, allowZero = false): void {
  try {
    assertRupiah(value, field);
  } catch {
    throw new Error(`${field} harus berupa bilangan Rupiah bulat ${allowZero ? "nonnegatif" : "positif"}.`);
  }
  if (!allowZero && value === 0) {
    throw new Error(`${field} harus berupa bilangan Rupiah bulat positif.`);
  }
}

export async function openLocalCashSession(
  database: SqliteMigrationAdapter,
  input: OpenCashSessionInput,
): Promise<CashSessionResult> {
  assertMoney(input.openingCash, "Modal awal", true);
  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.cashierId, tenantId: input.tenantId,
      permission: "cash.manage", branchId: input.branchId,
    });
    const existing = await database.query<{
      id: string; tenant_id: string; branch_id: string; cashier_id: string;
      opening_cash: number; closed_at: string | null;
    }>(
      "SELECT id, tenant_id, branch_id, cashier_id, opening_cash, closed_at FROM cash_sessions WHERE id = ?;",
      [input.id],
    );
    if (existing[0]) {
      const row = existing[0];
      if (row.tenant_id !== input.tenantId || row.branch_id !== input.branchId ||
          row.cashier_id !== input.cashierId || Number(row.opening_cash) !== input.openingCash) {
        throw new Error("ID sesi kas sudah digunakan untuk data yang berbeda.");
      }
      return { id: row.id, duplicate: true };
    }

    const branch = await database.query<{ id: string }>(
      "SELECT id FROM branches WHERE tenant_id = ? AND id = ? AND status = 'active';",
      [input.tenantId, input.branchId],
    );
    if (!branch[0]) throw new Error("Cabang tidak ditemukan atau tidak aktif.");
    await database.query(
      `INSERT INTO cash_sessions (
        id, tenant_id, branch_id, cashier_id, opened_at, opening_cash, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [input.id, input.tenantId, input.branchId, input.cashierId, input.openedAt, input.openingCash, input.note?.trim() || null],
    );
    return { id: input.id, duplicate: false };
  });
}

export async function recordLocalCashMovement(
  database: SqliteMigrationAdapter,
  input: CashMovementInput,
): Promise<CashSessionResult> {
  assertMoney(input.amount, "Nominal kas");
  const reason = input.reason.trim();
  if (!reason || reason.length > 500) throw new Error("Alasan kas wajib diisi (maksimal 500 karakter).");

  return database.transaction(async () => {
    const sessionScope = await database.query<{ branch_id: string }>(
      "SELECT branch_id FROM cash_sessions WHERE tenant_id = ? AND id = ?;",
      [input.tenantId, input.cashSessionId],
    );
    if (!sessionScope[0]) throw new Error("Sesi kas tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.createdBy, tenantId: input.tenantId,
      permission: "cash.manage", branchId: sessionScope[0].branch_id,
    });
    const existing = await database.query<{
      id: string; tenant_id: string; cash_session_id: string; type: string;
      amount: number; reason: string; created_by: string;
    }>(
      "SELECT id, tenant_id, cash_session_id, type, amount, reason, created_by FROM cash_movements WHERE id = ?;",
      [input.id],
    );
    if (existing[0]) {
      const row = existing[0];
      if (row.tenant_id !== input.tenantId || row.cash_session_id !== input.cashSessionId ||
          row.type !== input.type || Number(row.amount) !== input.amount ||
          row.reason !== reason || row.created_by !== input.createdBy) {
        throw new Error("ID pergerakan kas sudah digunakan untuk data yang berbeda.");
      }
      return { id: row.id, duplicate: true };
    }

    const session = await database.query<{ id: string; branch_id: string }>(
      "SELECT id, branch_id FROM cash_sessions WHERE tenant_id = ? AND id = ? AND closed_at IS NULL;",
      [input.tenantId, input.cashSessionId],
    );
    if (!session[0]) throw new Error("Sesi kas tidak ditemukan atau sudah ditutup.");
    await database.query(
      `INSERT INTO cash_movements (
        id, tenant_id, cash_session_id, type, amount, reason, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
      [input.id, input.tenantId, input.cashSessionId, input.type, input.amount, reason, input.createdBy, input.createdAt],
    );
    return { id: input.id, duplicate: false };
  });
}

export async function closeLocalCashSession(
  database: SqliteMigrationAdapter,
  input: CloseCashSessionInput,
): Promise<CashSessionResult> {
  assertMoney(input.countedCash, "Uang fisik saat tutup kas", true);
  return database.transaction(async () => {
    const sessions = await database.query<{
      id: string; branch_id: string; opening_cash: number; closed_at: string | null;
      expected_cash: number | null; counted_cash: number | null;
    }>(
      `SELECT id, branch_id, opening_cash, closed_at, expected_cash, counted_cash
       FROM cash_sessions WHERE tenant_id = ? AND id = ?;`,
      [input.tenantId, input.cashSessionId],
    );
    const session = sessions[0];
    if (!session) throw new Error("Sesi kas tidak ditemukan.");
    await assertLocalAuthorization(database, {
      userId: input.closedBy, tenantId: input.tenantId,
      permission: "cash.manage", branchId: session.branch_id,
    });
    if (session.closed_at) {
      if (Number(session.counted_cash) !== input.countedCash) {
        throw new Error("Sesi kas sudah ditutup dengan jumlah uang fisik yang berbeda.");
      }
      return { id: session.id, expectedCash: Number(session.expected_cash), duplicate: true };
    }

    const movements = await database.query<{ net: number }>(
      `SELECT COALESCE(SUM(CASE
        WHEN type = 'cash_in' THEN amount
        ELSE -amount END), 0) AS net
       FROM cash_movements WHERE tenant_id = ? AND cash_session_id = ?;`,
      [input.tenantId, input.cashSessionId],
    );
    const sales = await database.query<{ total: number }>(
      `SELECT COALESCE(SUM(sp.amount), 0) AS total
       FROM sale_payments sp
       JOIN sales s ON s.tenant_id = sp.tenant_id AND s.id = sp.sale_id
       WHERE s.tenant_id = ? AND s.cash_session_id = ?
         AND sp.type = 'cash';`,
      [input.tenantId, input.cashSessionId],
    );
    const expectedCash = Number(session.opening_cash) +
      Number(movements[0]?.net ?? 0) + Number(sales[0]?.total ?? 0);
    if (!Number.isSafeInteger(expectedCash) || expectedCash < 0) {
      throw new Error("Perhitungan kas yang diharapkan tidak valid.");
    }

    await database.query(
      `UPDATE cash_sessions
       SET closed_at = ?, expected_cash = ?, counted_cash = ?,
           note = CASE WHEN ? IS NULL OR ? = '' THEN note ELSE ? END
       WHERE tenant_id = ? AND id = ? AND closed_at IS NULL
       RETURNING id;`,
      [input.closedAt, expectedCash, input.countedCash, input.note?.trim() || null,
        input.note?.trim() || null, input.note?.trim() || null, input.tenantId, input.cashSessionId],
    );
    return { id: session.id, expectedCash, duplicate: false };
  });
}

export interface LocalCashSessionSummary {
  id: string;
  openingCash: number;
  openedAt: string;
}
export async function getLocalCashSession(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<LocalCashSessionSummary | null> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "pos.access", branchId: input.branchId,
  });
  const rows = await database.query<{ id: string; opening_cash: number; opened_at: string }>(
    `SELECT id, opening_cash, opened_at FROM cash_sessions
     WHERE tenant_id = ? AND branch_id = ? AND cashier_id = ? AND closed_at IS NULL
     ORDER BY opened_at DESC LIMIT 1;`,
    [input.tenantId, input.branchId, input.userId],
  );
  const row = rows[0];
  return row ? { id: row.id, openingCash: Number(row.opening_cash), openedAt: row.opened_at } : null;
}


export interface LocalCashSessionHistoryRow {
  id: string;
  branchId: string;
  branchName: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  cashSales: number;
  cashIn: number;
  cashOut: number;
  expenses: number;
  expectedCash: number | null;
  countedCash: number | null;
  difference: number | null;
  note: string | null;
  reviewId: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewNote: string | null;
}

export interface LocalCashMovementRow {
  id: string;
  type: "cash_in" | "cash_out" | "expense";
  amount: number;
  reason: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface CashReconciliationReviewResult { id: string; duplicate: boolean }

export async function reviewLocalCashReconciliation(
  database: SqliteMigrationAdapter,
  input: { id: string; tenantId: string; userId: string; branchId: string; cashSessionId: string; reviewedAt: string; note: string },
): Promise<CashReconciliationReviewResult> {
  const note = input.note.trim();
  if (note.length < 5 || note.length > 1000) throw new Error("Catatan pemeriksaan wajib diisi (5–1.000 karakter).");
  return database.transaction(async () => {
    const sessions = await database.query<{ id: string; closed_at: string | null }>(
      "SELECT id, closed_at FROM cash_sessions WHERE tenant_id=? AND branch_id=? AND id=?;",
      [input.tenantId, input.branchId, input.cashSessionId],
    );
    if (!sessions[0]) throw new Error("Sesi kas tidak ditemukan pada cabang aktif.");
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "cash.manage", branchId: input.branchId });
    if (!sessions[0].closed_at) throw new Error("Pemeriksaan hanya dapat dicatat setelah sesi kas ditutup.");
    const existing = await database.query<{ id: string; reviewed_by: string; note: string }>(
      "SELECT id, reviewed_by, note FROM cash_reconciliation_reviews WHERE tenant_id=? AND cash_session_id=?;",
      [input.tenantId, input.cashSessionId],
    );
    if (existing[0]) {
      if (existing[0].reviewed_by === input.userId && existing[0].note === note) return { id: existing[0].id, duplicate: true };
      throw new Error("Sesi kas sudah memiliki catatan pemeriksaan final dan tidak dapat diubah.");
    }
    await database.query("INSERT INTO cash_reconciliation_reviews (id, tenant_id, cash_session_id, reviewed_by, reviewed_at, note) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;", [input.id, input.tenantId, input.cashSessionId, input.userId, input.reviewedAt, note]);
    return { id: input.id, duplicate: false };
  });
}

export async function listLocalCashSessionMovements(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; cashSessionId: string },
): Promise<LocalCashMovementRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "cash.manage", branchId: input.branchId,
  });
  const sessions = await database.query<{ id: string }>(
    "SELECT id FROM cash_sessions WHERE tenant_id=? AND branch_id=? AND id=?;",
    [input.tenantId, input.branchId, input.cashSessionId],
  );
  if (!sessions[0]) throw new Error("Sesi kas tidak ditemukan pada cabang aktif.");
  const rows = await database.query<{
    id: string; type: "cash_in" | "cash_out" | "expense"; amount: number;
    reason: string; created_by: string; created_by_name: string; created_at: string;
  }>(
    `SELECT cm.id, cm.type, cm.amount, cm.reason, cm.created_by,
       p.full_name AS created_by_name, cm.created_at
     FROM cash_movements cm
     JOIN profiles p ON p.id=cm.created_by
     WHERE cm.tenant_id=? AND cm.cash_session_id=?
     ORDER BY cm.created_at DESC, cm.id DESC LIMIT 500;`,
    [input.tenantId, input.cashSessionId],
  );
  return rows.map(row => ({
    id: row.id, type: row.type, amount: Number(row.amount), reason: row.reason,
    createdBy: row.created_by, createdByName: row.created_by_name, createdAt: row.created_at,
  }));
}

export async function listLocalCashSessionHistory(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; startDate?: string; endDate?: string },
): Promise<LocalCashSessionHistoryRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "cash.manage", branchId: input.branchId,
  });
  const validDate = (value: string | undefined): value is string =>
    value !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00.000Z")) &&
    new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) === value;
  if ((input.startDate !== undefined && !validDate(input.startDate)) ||
      (input.endDate !== undefined && !validDate(input.endDate))) {
    throw new Error("Filter tanggal kas tidak valid.");
  }
  if (input.startDate && input.endDate && input.startDate > input.endDate) {
    throw new Error("Tanggal awal tidak boleh melewati tanggal akhir.");
  }
  const rows = await database.query<{
    id: string; branch_id: string; branch_name: string; cashier_id: string; cashier_name: string;
    opened_at: string; closed_at: string | null; opening_cash: number; cash_sales: number;
    cash_in: number; cash_out: number; expenses: number; expected_cash: number | null;
    counted_cash: number | null; note: string | null;
    review_id: string | null; reviewed_at: string | null; reviewed_by: string | null;
    reviewer_name: string | null; review_note: string | null;
  }>(
    `SELECT cs.id, cs.branch_id, b.name AS branch_name, cs.cashier_id,
       p.full_name AS cashier_name, cs.opened_at, cs.closed_at, cs.opening_cash,
       COALESCE((SELECT SUM(sp.amount) FROM sale_payments sp
         JOIN sales s ON s.tenant_id=sp.tenant_id AND s.id=sp.sale_id
         WHERE s.tenant_id=cs.tenant_id AND s.cash_session_id=cs.id AND sp.type='cash'),0) AS cash_sales,
       COALESCE((SELECT SUM(cm.amount) FROM cash_movements cm
         WHERE cm.tenant_id=cs.tenant_id AND cm.cash_session_id=cs.id AND cm.type='cash_in'),0) AS cash_in,
       COALESCE((SELECT SUM(cm.amount) FROM cash_movements cm
         WHERE cm.tenant_id=cs.tenant_id AND cm.cash_session_id=cs.id AND cm.type='cash_out'),0) AS cash_out,
       COALESCE((SELECT SUM(cm.amount) FROM cash_movements cm
         WHERE cm.tenant_id=cs.tenant_id AND cm.cash_session_id=cs.id AND cm.type='expense'),0) AS expenses,
       cs.expected_cash, cs.counted_cash, cs.note,
       cr.id AS review_id, cr.reviewed_at, cr.reviewed_by,
       rp.full_name AS reviewer_name, cr.note AS review_note
     FROM cash_sessions cs
     JOIN branches b ON b.tenant_id=cs.tenant_id AND b.id=cs.branch_id
     JOIN profiles p ON p.id=cs.cashier_id
     LEFT JOIN cash_reconciliation_reviews cr ON cr.tenant_id=cs.tenant_id AND cr.cash_session_id=cs.id
     LEFT JOIN profiles rp ON rp.id=cr.reviewed_by
     WHERE cs.tenant_id=? AND cs.branch_id=?
       AND (? IS NULL OR date(cs.opened_at,'+7 hours') >= date(?))
       AND (? IS NULL OR date(cs.opened_at,'+7 hours') <= date(?))
     ORDER BY cs.opened_at DESC LIMIT 200;`,
    [input.tenantId, input.branchId, input.startDate ?? null, input.startDate ?? null, input.endDate ?? null, input.endDate ?? null],
  );
  return rows.map(row => {
    const openingCash=Number(row.opening_cash), cashSales=Number(row.cash_sales);
    const cashIn=Number(row.cash_in), cashOut=Number(row.cash_out), expenses=Number(row.expenses);
    const expected = row.expected_cash == null ? openingCash + cashSales + cashIn - cashOut - expenses : Number(row.expected_cash);
    const counted = row.counted_cash == null ? null : Number(row.counted_cash);
    return {
      id:row.id, branchId:row.branch_id, branchName:row.branch_name,
      cashierId:row.cashier_id, cashierName:row.cashier_name, openedAt:row.opened_at,
      closedAt:row.closed_at, openingCash, cashSales, cashIn, cashOut, expenses,
      expectedCash:expected, countedCash:counted,
      difference:expected == null || counted == null ? null : counted-expected,
      note:row.note, reviewId:row.review_id, reviewedAt:row.reviewed_at,
      reviewedBy:row.reviewed_by, reviewerName:row.reviewer_name, reviewNote:row.review_note,
    };
  });
}
