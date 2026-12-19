import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

export interface LocalCustomerInput {
  id?: string | null;
  name: string;
  whatsapp?: string | null;
  email?: string | null;
  address?: string | null;
  memberNumber?: string | null;
  membershipId?: string | null;
  isMember?: boolean;
  creditLimit?: number | null;
  note?: string | null;
}
export interface LocalCustomerRow {
  id: string; name: string; whatsapp: string | null; email: string | null;
  address: string | null; memberNumber: string | null; membershipId: string | null;
  membershipName: string | null; isMember: boolean; pointsBalance: number;
  totalSpent: number; creditLimit: number | null; note: string | null;
}
function cleanText(value: unknown, label: string, max: number, required = false): string | null {
  if (value == null || value === "") {
    if (required) throw new Error(label + " wajib diisi.");
    return null;
  }
  if (typeof value !== "string") throw new Error(label + " tidak valid.");
  const result = value.trim();
  if ((!result && required) || result.length > max) throw new Error(label + " tidak valid.");
  return result || null;
}
function validate(input: LocalCustomerInput) {
  if (!input || typeof input !== "object") throw new Error("Data pelanggan tidak valid.");
  const name = cleanText(input.name, "Nama pelanggan", 120, true)!;
  const whatsapp = cleanText(input.whatsapp, "Nomor WhatsApp", 20);
  if (whatsapp && !/^[0-9+]{6,20}$/.test(whatsapp)) throw new Error("Nomor WhatsApp harus 6–20 digit dan boleh diawali +.");
  const email = cleanText(input.email, "Email", 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Format email tidak valid.");
  const memberNumber = cleanText(input.memberNumber, "Nomor member", 40);
  const membershipId = cleanText(input.membershipId, "Jenis keanggotaan", 64);
  const creditLimit = input.creditLimit == null ? null : input.creditLimit;
  if (creditLimit !== null && (!Number.isSafeInteger(creditLimit) || creditLimit < 0 || creditLimit > 1_000_000_000_000)) {
    throw new Error("Batas kredit harus berupa Rupiah bulat nonnegatif.");
  }
  return {
    name, whatsapp, email, address: cleanText(input.address, "Alamat", 1000),
    memberNumber, membershipId, isMember: input.isMember === true,
    creditLimit, note: cleanText(input.note, "Catatan", 1000),
  };
}
export async function listLocalCustomers(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; search?: string },
): Promise<LocalCustomerRow[]> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "customers.view" });
  const term = (input.search ?? "").trim().slice(0, 100);
  const rows = await database.query<{
    id:string; name:string; whatsapp:string|null; email:string|null; address:string|null;
    member_number:string|null; membership_id:string|null; membership_name:string|null;
    is_member:number; points_balance:number; total_spent:number; credit_limit:number|null; note:string|null;
  }>(
    `SELECT c.id,c.name,c.whatsapp,c.email,c.address,c.member_number,c.membership_id,
       m.name AS membership_name,c.is_member,c.points_balance,c.total_spent,c.credit_limit,c.note
     FROM customers c LEFT JOIN memberships m
       ON m.tenant_id=c.tenant_id AND m.id=c.membership_id
     WHERE c.tenant_id=? AND c.deleted_at IS NULL
       AND (?='' OR c.name LIKE '%'||?||'%' OR c.whatsapp LIKE '%'||?||'%' OR c.member_number LIKE '%'||?||'%')
     ORDER BY c.name COLLATE NOCASE LIMIT 500;`,
    [input.tenantId,term,term,term,term],
  );
  return rows.map(r => ({
    id:r.id,name:r.name,whatsapp:r.whatsapp,email:r.email,address:r.address,
    memberNumber:r.member_number,membershipId:r.membership_id,membershipName:r.membership_name,
    isMember:r.is_member===1,pointsBalance:Number(r.points_balance),totalSpent:Number(r.total_spent),
    creditLimit:r.credit_limit==null?null:Number(r.credit_limit),note:r.note,
  }));
}
export async function saveLocalCustomer(
  database: SqliteMigrationAdapter,
  input: { userId:string; tenantId:string; customer:LocalCustomerInput },
): Promise<{id:string;created:boolean}> {
  const data=validate(input.customer);
  const id=input.customer.id?.trim() || randomUUID();
  if (id.length>64) throw new Error("ID pelanggan tidak valid.");
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{
      userId:input.userId,tenantId:input.tenantId,
      permission:input.customer.id?"customers.manage":"customers.create",
    });
    if(data.membershipId){
      const membership=await database.query<{id:string}>(
        "SELECT id FROM memberships WHERE tenant_id=? AND id=? LIMIT 1;",
        [input.tenantId,data.membershipId],
      );
      if(!membership[0]) throw new Error("Jenis keanggotaan tidak ditemukan.");
    }
    const existing=await database.query<{id:string}>(
      "SELECT id FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL LIMIT 1;",
      [input.tenantId,id],
    );
    if(input.customer.id&&!existing[0]) throw new Error("Pelanggan tidak ditemukan atau sudah dihapus.");
    const now=new Date().toISOString();
    if(existing[0]){
      await database.query(
        `UPDATE customers SET name=?,whatsapp=?,email=?,address=?,member_number=?,membership_id=?,
         is_member=?,credit_limit=?,note=?,updated_at=? WHERE tenant_id=? AND id=?;`,
        [data.name,data.whatsapp,data.email,data.address,data.memberNumber,data.membershipId,
         data.isMember?1:0,data.creditLimit,data.note,now,input.tenantId,id],
      );
      return {id,created:false};
    }
    await database.query(
      `INSERT INTO customers(id,tenant_id,name,whatsapp,email,address,member_number,membership_id,
       is_member,credit_limit,note,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?);`,
      [id,input.tenantId,data.name,data.whatsapp,data.email,data.address,data.memberNumber,
       data.membershipId,data.isMember?1:0,data.creditLimit,data.note,now,now],
    );
    return {id,created:true};
  });
}


export interface LocalCustomerSaleHistoryRow {
  id: string; invoiceNumber: string; branchName: string; createdAt: string;
  status: "completed" | "voided" | "partially_returned" | "returned";
  paymentStatus: "paid" | "partial" | "unpaid";
  grandTotal: number; paidAmount: number; dueAmount: number;
}

/** Customer transaction statement for the active branch only. */
export async function listLocalCustomerSaleHistory(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; customerId: string },
): Promise<LocalCustomerSaleHistoryRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "sales.view", branchId: input.branchId,
  });
  const customer = await database.query<{ id: string }>(
    "SELECT id FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL LIMIT 1;",
    [input.tenantId, input.customerId],
  );
  if (!customer[0]) throw new Error("Pelanggan tidak ditemukan.");
  const rows = await database.query<{
    id: string; invoice_number: string; branch_name: string; created_at: string;
    status: LocalCustomerSaleHistoryRow["status"]; payment_status: LocalCustomerSaleHistoryRow["paymentStatus"];
    grand_total: number; paid_amount: number; due_amount: number;
  }>(
    `SELECT s.id,s.invoice_number,b.name AS branch_name,s.created_at,s.status,s.payment_status,
       s.grand_total,s.paid_amount,s.due_amount
     FROM sales s JOIN branches b ON b.tenant_id=s.tenant_id AND b.id=s.branch_id
     WHERE s.tenant_id=? AND s.branch_id=? AND s.customer_id=?
     ORDER BY s.created_at DESC,s.id DESC LIMIT 100;`,
    [input.tenantId, input.branchId, input.customerId],
  );
  return rows.map(row => ({
    id: row.id, invoiceNumber: row.invoice_number, branchName: row.branch_name, createdAt: row.created_at,
    status: row.status, paymentStatus: row.payment_status, grandTotal: Number(row.grand_total),
    paidAmount: Number(row.paid_amount), dueAmount: Number(row.due_amount),
  }));
}


export interface LocalPosCustomer {
  id: string;
  name: string;
  whatsapp: string | null;
  isMember: boolean;
}

/** Cashier-safe customer lookup: POS access is sufficient; management permissions are not required. */
export async function listLocalPosCustomers(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; search?: string },
): Promise<LocalPosCustomer[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "pos.access", branchId: input.branchId,
  });
  const term = (input.search ?? "").trim().slice(0, 100);
  const rows = await database.query<{
    id: string; name: string; whatsapp: string | null; is_member: number;
  }>(
    `SELECT id, name, whatsapp, is_member FROM customers
     WHERE tenant_id = ? AND deleted_at IS NULL
       AND (? = '' OR name LIKE '%' || ? || '%' OR whatsapp LIKE '%' || ? || '%' OR member_number LIKE '%' || ? || '%')
     ORDER BY name COLLATE NOCASE LIMIT 500;`,
    [input.tenantId, term, term, term, term],
  );
  return rows.map(row => ({
    id: row.id, name: row.name, whatsapp: row.whatsapp, isMember: row.is_member === 1,
  }));
}
