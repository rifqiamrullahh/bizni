import { randomUUID } from "node:crypto";
import { assertLocalAuthorization } from "./authorization";
import {
  hashLocalPassword,
  hashLocalPin,
  verifyLocalPassword,
} from "./credentials";
import type { SqliteMigrationAdapter } from "./migrations";

export interface MasterInput {
  kind: "categories" | "brands" | "units";
  id?: string;
  name: string;
  allowDecimal?: boolean;
  remove?: boolean;
}
export interface ProfileInput {
  fullName: string;
  phone: string;
  password: string;
  newPassword?: string;
  newPin?: string;
}
export async function saveMaster(
  db: SqliteMigrationAdapter,
  ctx: { tenantId: string; userId: string; branchId: string },
  input: MasterInput,
) {
  const table = input.kind;
  if (table !== "categories" && table !== "brands" && table !== "units")
    throw Error("Jenis data tidak valid.");
  const column = {
    categories: "category_id",
    brands: "brand_id",
    units: "unit_id",
  }[table];
  const name = input.name.trim();
  if (!name || name.length > (table === "units" ? 30 : 80))
    throw Error("Nama tidak valid.");
  const id = input.id || randomUUID(),
    now = new Date().toISOString();
  return db.transaction(async () => {
    await assertLocalAuthorization(db, {
      ...ctx,
      permission: "products.manage",
    });
    if (input.id) {
      const existing = await db.query(
        `SELECT id FROM ${table} WHERE id=? AND tenant_id=?`,
        [id, ctx.tenantId],
      );
      if (!existing.length) throw Error("Data tidak ditemukan.");
    }
    if (input.remove) {
      if (!input.id) throw Error("Pilih data.");
      if (
        (
          await db.query(
            `SELECT id FROM products WHERE tenant_id=? AND ${column}=? LIMIT 1`,
            [ctx.tenantId, id],
          )
        ).length
      )
        throw Error("Masih dipakai produk. Pindahkan produk terlebih dahulu.");
      await db.query(`DELETE FROM ${table} WHERE tenant_id=? AND id=?`, [
        ctx.tenantId,
        id,
      ]);
    } else {
      if (
        (
          await db.query(
            `SELECT id FROM ${table} WHERE tenant_id=? AND lower(name)=lower(?) AND id<>? ${table === "units" ? "" : "AND deleted_at IS NULL"}`,
            [ctx.tenantId, name, id],
          )
        ).length
      )
        throw Error("Nama sudah dipakai.");
      if (input.id)
        await db.query(
          `UPDATE ${table} SET name=?,updated_at=? WHERE tenant_id=? AND id=?`,
          [name, now, ctx.tenantId, id],
        );
      else
        await db.query(
          `INSERT INTO ${table}(id,tenant_id,name,created_at,updated_at) VALUES(?,?,?,?,?)`,
          [id, ctx.tenantId, name, now, now],
        );
      if (table === "units" && !input.id)
        await db.query(
          "UPDATE units SET allow_decimal=? WHERE tenant_id=? AND id=?",
          [input.allowDecimal === true ? 1 : 0, ctx.tenantId, id],
        );
    }
    return { id };
  });
}
export async function saveProfile(
  db: SqliteMigrationAdapter,
  userId: string,
  input: ProfileInput,
) {
  const fullName = input.fullName.trim(),
    phone = input.phone.trim();
  if (
    fullName.length < 2 ||
    fullName.length > 120 ||
    (phone && !/^[+0-9 ()-]{6,20}$/.test(phone))
  )
    throw Error("Nama atau telepon tidak valid.");
  const [row] = await db.query<{ password_hash: string }>(
    "SELECT password_hash FROM profiles WHERE id=? AND status='active'",
    [userId],
  );
  if (!row || !(await verifyLocalPassword(input.password, row.password_hash)))
    throw Error("Kata sandi saat ini salah.");
  if (input.newPassword && input.newPassword.trim() !== input.newPassword)
    throw Error("Jangan awali atau akhiri kata sandi dengan spasi.");
  const password = input.newPassword
    ? await hashLocalPassword(input.newPassword)
    : null;
  const pin = input.newPin ? await hashLocalPin(input.newPin) : null;
  const updated = await db.query(
    "UPDATE profiles SET full_name=?,phone=?,password_hash=COALESCE(?,password_hash),pin_hash=COALESCE(?,pin_hash),updated_at=? WHERE id=? AND password_hash=? AND status='active' RETURNING id",
    [
      fullName,
      phone || null,
      password,
      pin,
      new Date().toISOString(),
      userId,
      row.password_hash,
    ],
  );
  if (!updated.length) throw Error("Profil berubah. Masuk kembali.");
  return { fullName };
}

export interface BranchDetails {
  code: string;
  name: string;
  phone: string;
  address: string;
}
export async function updateBranch(
  db: SqliteMigrationAdapter,
  ctx: { tenantId: string; branchId: string; userId: string },
  input: BranchDetails,
) {
  const code = input.code.trim().toUpperCase(),
    name = input.name.trim(),
    phone = input.phone.trim(),
    address = input.address.trim();
  if (
    !/^[A-Z0-9-]{1,12}$/.test(code) ||
    name.length < 2 ||
    name.length > 120 ||
    phone.length > 30 ||
    address.length > 300
  )
    throw Error("Periksa kode, nama dan kontak cabang.");
  return db.transaction(async () => {
    await assertLocalAuthorization(db, {
      ...ctx,
      permission: "branches.manage",
    });
    await db.query(
      "UPDATE branches SET code=?,name=?,phone=?,address=?,updated_at=? WHERE tenant_id=? AND id=?",
      [
        code,
        name,
        phone || null,
        address || null,
        new Date().toISOString(),
        ctx.tenantId,
        ctx.branchId,
      ],
    );
    return { name };
  });
}

export async function dashboardWeek(
  db: SqliteMigrationAdapter,
  tenant: string,
  branch: string,
  start: string,
  end: string,
) {
  const since = new Date(Date.parse(start) - 6 * 86400000).toISOString();
  const args = [tenant, branch, since, end];
  const series = await db.query<{
    day: string;
    revenue: number;
    profit: number;
    missing: number;
    orders: number;
  }>(
    `SELECT date(s.created_at,'+7 hours') AS day,SUM(s.grand_total) AS revenue,COUNT(*) AS orders,
    SUM(s.taxable_amount-CASE WHEN s.tax_inclusive=1 THEN s.tax_amount ELSE 0 END-s.total_cost) AS profit,
    MAX(EXISTS(SELECT 1 FROM sale_items i WHERE i.tenant_id=s.tenant_id AND i.sale_id=s.id AND i.unit_cost=0)) AS missing
   FROM sales s WHERE s.tenant_id=? AND s.branch_id=? AND s.created_at>=? AND s.created_at<? AND s.status<>'voided' GROUP BY day`,
    args,
  );
  const returns = await db.query<{ day: string; amount: number }>(
    `SELECT date(created_at,'+7 hours') AS day,SUM(refund_amount) AS amount FROM sale_returns WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<? GROUP BY day`,
    args,
  );
  const best = await db.query<{ sku: string; name: string; quantity: number }>(
    `SELECT i.sku,i.product_name AS name,SUM(i.quantity_milli-i.returned_quantity_milli) AS quantity
   FROM sales s JOIN sale_items i ON i.tenant_id=s.tenant_id AND i.sale_id=s.id
   WHERE s.tenant_id=? AND s.branch_id=? AND s.created_at>=? AND s.created_at<? AND s.status<>'voided'
   GROUP BY i.variant_id HAVING quantity>0 ORDER BY quantity DESC,i.sku LIMIT 5`,
    args,
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.parse(since) + i * 86400000 + 7 * 3600000)
      .toISOString()
      .slice(0, 10);
    const row = series.find((r) => r.day === day);
    const refunds = returns.find((r) => r.day === day)?.amount ?? 0;
    return {
      day,
      orders: row?.orders ?? 0,
      revenue: row?.revenue ?? 0,
      refunds,
      profit: row?.missing ? null : (row?.profit ?? 0) - refunds,
    };
  });
  return { days, best };
}
