import { assertLocalAuthorization } from "./authorization";
import type { SqliteMigrationAdapter } from "./migrations";

export type LocalPaymentMethodType = "cash" | "transfer" | "qris" | "ewallet" | "card";
export interface LocalManagedPaymentMethod {
  id: string; name: string; type: LocalPaymentMethodType; accountInfo: string | null; isActive: boolean; sortOrder: number;
}
export interface LocalPaymentMethodInput {
  id?: string | null; name: string; type: LocalPaymentMethodType; accountInfo?: string | null; isActive: boolean;
}
const TYPES: readonly LocalPaymentMethodType[] = ["cash", "transfer", "qris", "ewallet", "card"];

export async function listLocalManagedPaymentMethods(
  database: SqliteMigrationAdapter, input: { userId: string; tenantId: string },
): Promise<LocalManagedPaymentMethod[]> {
  await assertLocalAuthorization(database, { ...input, permission: "settings.manage" });
  const rows = await database.query<{id:string;name:string;type:LocalPaymentMethodType;account_info:string|null;is_active:number;sort_order:number}>(
    "SELECT id,name,type,account_info,is_active,sort_order FROM payment_methods WHERE tenant_id=? AND type<>'credit' ORDER BY sort_order,name COLLATE NOCASE;",
    [input.tenantId],
  );
  return rows.map(row => ({id:row.id,name:row.name,type:row.type,accountInfo:row.account_info,isActive:row.is_active===1,sortOrder:Number(row.sort_order)}));
}

export async function saveLocalManagedPaymentMethod(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; method: LocalPaymentMethodInput; now?: string },
): Promise<LocalManagedPaymentMethod> {
  const name=input.method.name.trim(), accountInfo=input.method.accountInfo?.trim()||null;
  if(name.length<1||name.length>80)throw new Error("Nama metode pembayaran harus 1–80 karakter.");
  if(!TYPES.includes(input.method.type))throw new Error("Jenis metode pembayaran tidak valid.");
  if(accountInfo&&accountInfo.length>160)throw new Error("Informasi rekening maksimal 160 karakter.");
  return database.transaction(async()=>{
    const auth=await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"settings.manage"});
    if(!auth.isOwner)throw new Error("Hanya pemilik usaha yang dapat mengatur metode pembayaran.");
    const now=input.now??new Date().toISOString(), id=input.method.id?.trim()||crypto.randomUUID();
    if(input.method.id){
      const existing=await database.query<{id:string}>("SELECT id FROM payment_methods WHERE tenant_id=? AND id=? AND type<>'credit' LIMIT 1;",[input.tenantId,id]);
      if(!existing[0])throw new Error("Metode pembayaran tidak ditemukan.");
      await database.query("UPDATE payment_methods SET name=?,type=?,account_info=?,is_active=?,updated_at=? WHERE tenant_id=? AND id=? RETURNING id;",
        [name,input.method.type,accountInfo,input.method.isActive?1:0,now,input.tenantId,id]);
    }else{
      const rows=await database.query<{next_order:number}>("SELECT COALESCE(MAX(sort_order),-1)+1 AS next_order FROM payment_methods WHERE tenant_id=?;",[input.tenantId]);
      await database.query("INSERT INTO payment_methods(id,tenant_id,type,name,account_info,is_active,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id;",
        [id,input.tenantId,input.method.type,name,accountInfo,input.method.isActive?1:0,Number(rows[0]?.next_order??0),now,now]);
    }
    const rows=await database.query<{id:string;name:string;type:LocalPaymentMethodType;account_info:string|null;is_active:number;sort_order:number}>(
      "SELECT id,name,type,account_info,is_active,sort_order FROM payment_methods WHERE tenant_id=? AND id=? LIMIT 1;",[input.tenantId,id]);
    const row=rows[0];if(!row)throw new Error("Metode pembayaran gagal disimpan.");
    return{id:row.id,name:row.name,type:row.type,accountInfo:row.account_info,isActive:row.is_active===1,sortOrder:Number(row.sort_order)};
  });
}
