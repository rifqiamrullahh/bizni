import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

export interface LocalMembership {
  id: string; name: string; minTotalSpent: number; discountBp: number;
  pointMultiplierBp: number; sortOrder: number; customerCount: number;
}
export interface LocalLoyaltyRules {
  isActive: boolean; spendPerPoint: number; pointValue: number;
  minRedeemPoints: number; maxRedeemBp: number; expiryDays: number | null;
}
export interface LocalLoyaltyTransaction {
  id: string; type: "earn" | "redeem" | "expire" | "adjust" | "reverse";
  points: number; balanceAfter: number; saleId: string | null;
  note: string | null; createdByName: string | null; createdAt: string;
}
export async function listLocalMemberships(db: SqliteMigrationAdapter, input: {userId:string;tenantId:string}): Promise<LocalMembership[]> {
  await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"customers.view"});
  const rows=await db.query<{id:string;name:string;min_total_spent:number;discount_bp:number;point_multiplier_bp:number;sort_order:number;customer_count:number}>(
    `SELECT m.id,m.name,m.min_total_spent,m.discount_bp,m.point_multiplier_bp,m.sort_order,
      (SELECT COUNT(*) FROM customers c WHERE c.tenant_id=m.tenant_id AND c.membership_id=m.id AND c.deleted_at IS NULL) customer_count
     FROM memberships m WHERE m.tenant_id=? ORDER BY m.sort_order,m.min_total_spent,m.name COLLATE NOCASE;`,[input.tenantId]);
  return rows.map(r=>({id:r.id,name:r.name,minTotalSpent:Number(r.min_total_spent),discountBp:Number(r.discount_bp),pointMultiplierBp:Number(r.point_multiplier_bp),sortOrder:Number(r.sort_order),customerCount:Number(r.customer_count)}));
}
export async function saveLocalMembership(db: SqliteMigrationAdapter,input:{userId:string;tenantId:string;membership:{id?:string|null;name:string;minTotalSpent:number;discountBp:number;pointMultiplierBp:number;sortOrder?:number}}):Promise<{id:string;created:boolean}>{
  const m=input.membership;
  if(!m||typeof m.name!=="string"||!m.name.trim()||m.name.trim().length>80)throw new Error("Nama tingkat member wajib diisi (maksimal 80 karakter).");
  for(const [value,label,max] of [[m.minTotalSpent,"Minimal belanja",1_000_000_000_000],[m.discountBp,"Diskon",10000],[m.pointMultiplierBp,"Pengali poin",100000],[m.sortOrder??0,"Urutan",100000]] as const){
    if(!Number.isSafeInteger(value)||value<0||value>max)throw new Error(label+" tidak valid.");
  }
  return db.transaction(async()=>{
    await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"loyalty.manage"});
    const id=m.id?.trim()||randomUUID(),now=new Date().toISOString();
    const existing=m.id?await db.query<{id:string}>("SELECT id FROM memberships WHERE tenant_id=? AND id=?;",[input.tenantId,id]):[];
    if(m.id&&!existing[0])throw new Error("Tingkat member tidak ditemukan.");
    if(existing[0])await db.query("UPDATE memberships SET name=?,min_total_spent=?,discount_bp=?,point_multiplier_bp=?,sort_order=?,updated_at=? WHERE tenant_id=? AND id=?;",[m.name.trim(),m.minTotalSpent,m.discountBp,m.pointMultiplierBp,m.sortOrder??0,now,input.tenantId,id]);
    else await db.query("INSERT INTO memberships(id,tenant_id,name,min_total_spent,discount_bp,point_multiplier_bp,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?);",[id,input.tenantId,m.name.trim(),m.minTotalSpent,m.discountBp,m.pointMultiplierBp,m.sortOrder??0,now,now]);
    return {id,created:!existing[0]};
  });
}
export async function getLocalLoyaltyRules(db:SqliteMigrationAdapter,input:{userId:string;tenantId:string}):Promise<LocalLoyaltyRules>{
  await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"customers.view"});
  const rows=await db.query<{is_active:number;spend_per_point:number;point_value:number;min_redeem_points:number;max_redeem_bp:number;expiry_days:number|null}>("SELECT is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,expiry_days FROM loyalty_rules WHERE tenant_id=?;",[input.tenantId]);
  const r=rows[0];return r?{isActive:r.is_active===1,spendPerPoint:Number(r.spend_per_point),pointValue:Number(r.point_value),minRedeemPoints:Number(r.min_redeem_points),maxRedeemBp:Number(r.max_redeem_bp),expiryDays:r.expiry_days===null?null:Number(r.expiry_days)}:{isActive:false,spendPerPoint:10000,pointValue:100,minRedeemPoints:0,maxRedeemBp:5000,expiryDays:null};
}
export async function saveLocalLoyaltyRules(db:SqliteMigrationAdapter,input:{userId:string;tenantId:string;rules:LocalLoyaltyRules}):Promise<LocalLoyaltyRules>{
  const r=input.rules;
  if(!r||typeof r.isActive!=="boolean")throw new Error("Pengaturan loyalitas tidak valid.");
  for(const [value,label,min,max] of [[r.spendPerPoint,"Belanja per poin",1,1_000_000_000],[r.pointValue,"Nilai satu poin",0,1_000_000],[r.minRedeemPoints,"Minimal penukaran",0,1_000_000_000],[r.maxRedeemBp,"Batas diskon penukaran",0,10000]] as const)if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(label+" tidak valid.");
  if(r.expiryDays!==null&&(!Number.isSafeInteger(r.expiryDays)||r.expiryDays<1||r.expiryDays>36500))throw new Error("Masa berlaku poin harus 1–36.500 hari atau kosong.");
  return db.transaction(async()=>{
    await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"loyalty.manage"});
    const now=new Date().toISOString();
    await db.query(`INSERT INTO loyalty_rules(id,tenant_id,is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,expiry_days,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET is_active=excluded.is_active,spend_per_point=excluded.spend_per_point,
      point_value=excluded.point_value,min_redeem_points=excluded.min_redeem_points,max_redeem_bp=excluded.max_redeem_bp,expiry_days=excluded.expiry_days,updated_at=excluded.updated_at;`,
      [randomUUID(),input.tenantId,r.isActive?1:0,r.spendPerPoint,r.pointValue,r.minRedeemPoints,r.maxRedeemBp,r.expiryDays,now,now]);
    return r;
  });
}
export async function listLocalCustomerLoyaltyHistory(db:SqliteMigrationAdapter,input:{userId:string;tenantId:string;customerId:string}):Promise<LocalLoyaltyTransaction[]>{
  await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"customers.view"});
  const customer=await db.query<{id:string}>("SELECT id FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",[input.tenantId,input.customerId]);
  if(!customer[0])throw new Error("Pelanggan tidak ditemukan.");
  const rows=await db.query<{id:string;type:LocalLoyaltyTransaction["type"];points:number;balance_after:number;sale_id:string|null;note:string|null;created_by_name:string|null;created_at:string}>(
    `SELECT lt.id,lt.type,lt.points,lt.balance_after,lt.sale_id,lt.note,p.full_name created_by_name,lt.created_at
     FROM loyalty_transactions lt LEFT JOIN profiles p ON p.id=lt.created_by
     WHERE lt.tenant_id=? AND lt.customer_id=? ORDER BY lt.created_at DESC,lt.id DESC LIMIT 200;`,[input.tenantId,input.customerId]);
  return rows.map(r=>({id:r.id,type:r.type,points:Number(r.points),balanceAfter:Number(r.balance_after),saleId:r.sale_id,note:r.note,createdByName:r.created_by_name,createdAt:r.created_at}));
}


export async function redeemLocalCustomerPoints(
  db: SqliteMigrationAdapter,
  input: { id: string; userId: string; tenantId: string; customerId: string; points: number; note: string; createdAt: string },
): Promise<{ id: string; duplicate: boolean; valueAmount: number; balanceAfter: number }> {
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(input.id)) throw new Error("ID penukaran poin tidak valid.");
  if (!Number.isSafeInteger(input.points) || input.points <= 0) throw new Error("Jumlah poin harus bilangan bulat positif.");
  const note = input.note.trim();
  if (note.length < 5 || note.length > 500) throw new Error("Catatan reward harus 5–500 karakter.");
  if (!Number.isFinite(Date.parse(input.createdAt))) throw new Error("Tanggal penukaran tidak valid.");
  return db.transaction(async () => {
    await assertLocalAuthorization(db,{userId:input.userId,tenantId:input.tenantId,permission:"loyalty.manage"});
    const existing = await db.query<{id:string;customer_id:string;points:number;value_amount:number;loyalty_transaction_id:string}>(
      "SELECT id,customer_id,points,value_amount,loyalty_transaction_id FROM loyalty_redemptions WHERE tenant_id=? AND id=?;",
      [input.tenantId,input.id],
    );
    if (existing[0]) {
      const row = existing[0];
      const same = row.customer_id===input.customerId && Number(row.points)===input.points &&
        row.loyalty_transaction_id==="loyalty-tx-"+input.id;
      if (!same) throw new Error("ID penukaran sudah digunakan untuk data berbeda.");
      const balance = await db.query<{points_balance:number}>("SELECT points_balance FROM customers WHERE tenant_id=? AND id=?;",[input.tenantId,input.customerId]);
      return {id:input.id,duplicate:true,valueAmount:Number(row.value_amount),balanceAfter:Number(balance[0]?.points_balance??0)};
    }
    const rules = await db.query<{is_active:number;point_value:number;min_redeem_points:number}>(
      "SELECT is_active,point_value,min_redeem_points FROM loyalty_rules WHERE tenant_id=?;",
      [input.tenantId],
    );
    const rule = rules[0];
    if (!rule || rule.is_active!==1) throw new Error("Program poin belum aktif.");
    if (input.points < Number(rule.min_redeem_points)) throw new Error("Jumlah poin belum mencapai minimal penukaran.");
    const valueAmount = input.points * Number(rule.point_value);
    if (!Number.isSafeInteger(valueAmount) || valueAmount <= 0) throw new Error("Nilai reward poin tidak valid.");
    const customers = await db.query<{points_balance:number}>(
      "SELECT points_balance FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",
      [input.tenantId,input.customerId],
    );
    if (!customers[0]) throw new Error("Pelanggan tidak ditemukan atau sudah diarsipkan.");
    const balanceAfter = Number(customers[0].points_balance)-input.points;
    if (!Number.isSafeInteger(balanceAfter) || balanceAfter<0) throw new Error("Saldo poin pelanggan tidak mencukupi.");
    const transactionId = "loyalty-tx-"+input.id;
    await db.query(
      `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,sale_id,expires_at,note,created_by,created_at)
       VALUES(?,?,?,'redeem',?,?,NULL,NULL,?,?,?);`,
      [transactionId,input.tenantId,input.customerId,-input.points,balanceAfter,"Penukaran reward: "+note,input.userId,input.createdAt],
    );
    await db.query(
      `INSERT INTO loyalty_redemptions(id,tenant_id,customer_id,sale_id,loyalty_transaction_id,points,value_amount,created_at)
       VALUES(?,?,?,NULL,?,?,?,?);`,
      [input.id,input.tenantId,input.customerId,transactionId,input.points,valueAmount,input.createdAt],
    );
    return {id:input.id,duplicate:false,valueAmount,balanceAfter};
  });
}


export interface ExpireLocalLoyaltyPointsResult {
  expiredLots: number;
  expiredPoints: number;
  skippedLots: number;
}

/**
 * Expires only untouched earning lots. If any negative point transaction was
 * recorded after an earn, its remaining balance cannot be attributed safely
 * without per-lot redemption allocations, so that lot is conservatively kept.
 */
export async function expireLocalLoyaltyPoints(
  db: SqliteMigrationAdapter,
  input: { tenantId: string; now: string; limit?: number },
): Promise<ExpireLocalLoyaltyPointsResult> {
  if (!input.tenantId.trim()) throw new Error("Tenant loyalitas tidak valid.");
  if (!Number.isFinite(Date.parse(input.now))) throw new Error("Waktu kedaluwarsa poin tidak valid.");
  const limit = input.limit ?? 1000;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) {
    throw new Error("Batas pemrosesan kedaluwarsa poin tidak valid.");
  }
  return db.transaction(async () => {
    const due = await db.query<{
      id: string; customer_id: string; points: number; sale_id: string | null;
    }>(
      `SELECT e.id,e.customer_id,e.points,e.sale_id
       FROM loyalty_transactions e
       WHERE e.tenant_id=? AND e.type='earn' AND e.expires_at IS NOT NULL AND e.expires_at<=?
         AND NOT EXISTS (
           SELECT 1 FROM loyalty_transactions later
           WHERE later.tenant_id=e.tenant_id AND later.customer_id=e.customer_id
             AND later.points<0 AND later.created_at>=e.created_at
         )
         AND NOT EXISTS (
           SELECT 1 FROM loyalty_transactions already
           WHERE already.tenant_id=e.tenant_id AND already.id=('loyalty-expire-' || e.id)
         )
       ORDER BY e.expires_at ASC,e.created_at ASC,e.id ASC LIMIT ?;`,
      [input.tenantId,input.now,limit],
    );
    let expiredPoints = 0;
    let expiredLots = 0;
    let skippedLots = 0;
    for (const earn of due) {
      const points = Number(earn.points);
      const customers = await db.query<{ points_balance: number }>(
        "SELECT points_balance FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",
        [input.tenantId,earn.customer_id],
      );
      const balance = Number(customers[0]?.points_balance ?? 0);
      if (!customers[0] || !Number.isSafeInteger(points) || points <= 0 || balance < points) {
        skippedLots += 1;
        continue;
      }
      const balanceAfter = balance - points;
      await db.query(
        `INSERT INTO loyalty_transactions(
          id,tenant_id,customer_id,type,points,balance_after,sale_id,expires_at,note,created_by,created_at
        ) VALUES(?,?,?,'expire',?,?,?,NULL,?,NULL,?) RETURNING id;`,
        [
          "loyalty-expire-" + earn.id,input.tenantId,earn.customer_id,-points,
          balanceAfter,earn.sale_id,"Kedaluwarsa dari transaksi poin " + earn.id,input.now,
        ],
      );
      expiredLots += 1;
      expiredPoints += points;
    }
    return { expiredLots, expiredPoints, skippedLots };
  });
}
