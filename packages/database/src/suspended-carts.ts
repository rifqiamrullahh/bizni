import {parseDiscount} from "../../domain/src/offline-pricing";
import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";
export interface LocalSuspendedCartLine { variantId:string; quantityMilli:number }
export interface CartCharges {discount?:string;discounts?:Record<string,string>;shippingFee?:number}
function charges(raw:CartCharges,lines:LocalSuspendedCartLine[]):CartCharges{
 const discount=raw.discount??"",shippingFee=raw.shippingFee??0;
 if(!Number.isSafeInteger(shippingFee)||shippingFee<0||shippingFee>1e12)throw Error("Ongkir tidak valid.");
 parseDiscount(discount);
 const discounts=Object.fromEntries(lines.flatMap(line=>{
   const code=raw.discounts?.[line.variantId]??"";
   return parseDiscount(code)?[[line.variantId,code]]:[];
 }));
 return {discount,discounts,shippingFee};
}
export interface LocalSuspendedCart extends CartCharges { id:string; label:string; lines:LocalSuspendedCartLine[]; customerId:string|null; note:string|null; createdAt:string; updatedAt:string }
type Scope={userId:string;tenantId:string;branchId:string};
function validateLines(lines:unknown):asserts lines is LocalSuspendedCartLine[]{
 if(!Array.isArray(lines)||lines.length<1||lines.length>100)throw new Error("Keranjang tersimpan harus berisi 1–100 item.");
 const seen=new Set<string>();
 for(const line of lines){
  if(!line||typeof line.variantId!=="string"||line.variantId.length<1||line.variantId.length>64)throw new Error("Varian produk pada keranjang tidak valid.");
  if(seen.has(line.variantId))throw new Error("Varian duplikat pada keranjang tersimpan."); seen.add(line.variantId);
  if(!Number.isSafeInteger(line.quantityMilli)||line.quantityMilli<=0||line.quantityMilli>1_000_000_000)throw new Error("Kuantitas keranjang harus berupa bilangan bulat positif.");
 }
}
type Row={id:string;label:string;lines_json:string;customer_id:string|null;note:string|null;created_at:string;updated_at:string};
function mapCart(row:Row):LocalSuspendedCart{
 let lines:unknown;try{lines=JSON.parse(row.lines_json)}catch{throw new Error("Data keranjang tersimpan rusak.")}
 const payload=Array.isArray(lines)?{lines}:lines as CartCharges&{lines:unknown};
 lines=payload.lines;
 validateLines(lines);
 return{...charges(payload,lines),id:row.id,label:row.label,lines,customerId:row.customer_id,note:row.note,createdAt:row.created_at,updatedAt:row.updated_at};
}
export async function listLocalSuspendedCarts(db:SqliteMigrationAdapter,input:Scope):Promise<LocalSuspendedCart[]>{
 await assertLocalAuthorization(db,{...input,permission:"pos.access",branchId:input.branchId});
 const rows=await db.query<Row>("SELECT id,label,lines_json,customer_id,note,created_at,updated_at FROM suspended_carts WHERE tenant_id=? AND branch_id=? ORDER BY updated_at DESC LIMIT 50;",[input.tenantId,input.branchId]);
 return rows.map(mapCart);
}
export async function saveLocalSuspendedCart(db:SqliteMigrationAdapter,input:Scope&CartCharges&{label:string;lines:LocalSuspendedCartLine[];customerId?:string|null;note?:string|null}):Promise<LocalSuspendedCart>{
 const label=input.label.trim();if(label.length<1||label.length>100)throw new Error("Nama keranjang harus 1–100 karakter.");
 validateLines(input.lines);const note=input.note?.trim()||null;if(note&&note.length>500)throw new Error("Catatan maksimal 500 karakter.");
 return db.transaction(async()=>{
  await assertLocalAuthorization(db,{...input,permission:"pos.access",branchId:input.branchId});
  const ids=input.lines.map(x=>x.variantId),marks=ids.map(()=>"?").join(",");
  const variants=await db.query<{id:string}>(`SELECT id FROM product_variants WHERE tenant_id=? AND status='active' AND deleted_at IS NULL AND id IN (${marks});`,[input.tenantId,...ids]);
  if(variants.length!==ids.length)throw new Error("Produk pada keranjang tidak ditemukan atau sudah tidak aktif.");
  const customerId=input.customerId??null;
  if(customerId){const rows=await db.query<{id:string}>("SELECT id FROM customers WHERE tenant_id=? AND id=? AND deleted_at IS NULL;",[input.tenantId,customerId]);if(!rows[0])throw new Error("Pelanggan keranjang tidak ditemukan atau sudah diarsipkan.");}
  const id=randomUUID(),now=new Date().toISOString();
  await db.query("INSERT INTO suspended_carts(id,tenant_id,branch_id,created_by,label,lines_json,customer_id,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id;",[id,input.tenantId,input.branchId,input.userId,label,JSON.stringify({lines:input.lines,...charges(input,input.lines)}),customerId,note,now,now]);
  return{...charges(input,input.lines),id,label,lines:input.lines,customerId,note,createdAt:now,updatedAt:now};
 });
}
export async function deleteLocalSuspendedCart(db:SqliteMigrationAdapter,input:Scope&{cartId:string}):Promise<{deleted:true}>{
 if(typeof input.cartId!=="string"||input.cartId.length<1||input.cartId.length>64)throw new Error("ID keranjang tidak valid.");
 return db.transaction(async()=>{
  await assertLocalAuthorization(db,{...input,permission:"pos.access",branchId:input.branchId});
  const rows=await db.query<{id:string}>("DELETE FROM suspended_carts WHERE tenant_id=? AND branch_id=? AND id=? RETURNING id;",[input.tenantId,input.branchId,input.cartId]);
  if(!rows[0])throw new Error("Keranjang tersimpan tidak ditemukan.");return{deleted:true as const};
 });
}
