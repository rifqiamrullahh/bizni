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
  saleReturnId: string | null; note: string | null; createdByName: string | null; createdAt: string;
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
  const rows=await db.query<{id:string;type:LocalLoyaltyTransaction["type"];points:number;balance_after:number;sale_id:string|null;sale_return_id:string|null;note:string|null;created_by_name:string|null;created_at:string}>(
    `SELECT lt.id,lt.type,lt.points,lt.balance_after,lt.sale_id,lt.sale_return_id,lt.note,p.full_name created_by_name,lt.created_at
     FROM loyalty_transactions lt LEFT JOIN profiles p ON p.id=lt.created_by
     WHERE lt.tenant_id=? AND lt.customer_id=? ORDER BY lt.created_at DESC,lt.id DESC LIMIT 200;`,[input.tenantId,input.customerId]);
  return rows.map(r=>({id:r.id,type:r.type,points:Number(r.points),balanceAfter:Number(r.balance_after),saleId:r.sale_id,saleReturnId:r.sale_return_id,note:r.note,createdByName:r.created_by_name,createdAt:r.created_at}));
}
