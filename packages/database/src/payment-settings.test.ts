import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { listLocalManagedPaymentMethods,saveLocalManagedPaymentMethod } from "./payment-settings";

describe("local payment method settings",()=>{
 let database:NodeSqliteAdapter|undefined;
 afterEach(()=>database?.close());
 const owner={userId:"owner-1",tenantId:"tenant-1"};
 async function createDatabase(){
  database=new NodeSqliteAdapter(":memory:");
  const directory=fileURLToPath(new URL("../sqlite/migrations/",import.meta.url));
  await applyMigrations(database,await readSqliteMigrations(directory));
  await setupLocalBusiness(database,{
   tenantId:"tenant-1",tenantName:"Toko Contoh",profileId:"owner-1",username:"pemilik",fullName:"Pemilik",
   passwordHash:"owner-hash",pinHash:"pin-hash",recoverySecretHash:"a".repeat(64),
   roleId:"role-owner",tenantUserId:"membership-owner",branchId:"branch-1",branchCode:"PST",branchName:"Cabang Utama",
   warehouseId:"warehouse-1",warehouseCode:"UTAMA",warehouseName:"Gudang Utama",
   paymentMethodIds:{cash:"cash",transfer:"transfer",qris:"qris"},createdAt:"2026-12-18T08:00:00.000Z",
  });
 }
 it("lists seeded methods and creates an additional offline method",async()=>{
  await createDatabase();
  const before=await listLocalManagedPaymentMethods(database!,owner);
  expect(before.map(item=>item.id)).toEqual(["qris","transfer","cash"]);
  const created=await saveLocalManagedPaymentMethod(database!,{...owner,method:{
   name:"QRIS BRI",type:"qris",accountInfo:"Merchant 123",isActive:true,
  }});
  expect(created).toMatchObject({name:"QRIS BRI",type:"qris",accountInfo:"Merchant 123",isActive:true});
  expect(await listLocalManagedPaymentMethods(database!,owner)).toHaveLength(4);
 });
 it("updates and disables a method without deleting its identity",async()=>{
  await createDatabase();
  const saved=await saveLocalManagedPaymentMethod(database!,{...owner,method:{
   id:"transfer",name:"Transfer BCA",type:"transfer",accountInfo:"123456",isActive:false,
  }});
  expect(saved).toMatchObject({id:"transfer",name:"Transfer BCA",accountInfo:"123456",isActive:false});
  expect(await database!.query("SELECT is_active FROM payment_methods WHERE id='transfer';")).toEqual([{is_active:0}]);
 });
 it("rejects invalid names, types and missing method IDs",async()=>{
  await createDatabase();
  await expect(saveLocalManagedPaymentMethod(database!,{...owner,method:{name:"",type:"cash",isActive:true}})).rejects.toThrow(/Nama metode/);
  await expect(saveLocalManagedPaymentMethod(database!,{...owner,method:{name:"Uji",type:"invalid" as never,isActive:true}})).rejects.toThrow(/Jenis metode/);
  await expect(saveLocalManagedPaymentMethod(database!,{...owner,method:{id:"missing",name:"Uji",type:"cash",isActive:true}})).rejects.toThrow(/tidak ditemukan/);
 });
});
