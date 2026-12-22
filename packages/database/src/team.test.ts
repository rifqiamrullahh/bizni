import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { createLocalBranch,accessibleBranches,listLocalTeamRoles,listLocalTeamStaff,listLocalTeamBranches,saveLocalTeamRole,saveLocalTeamStaff } from "./team";

describe("local team and role management",()=>{
 let database:NodeSqliteAdapter|undefined;
 afterEach(()=>database?.close());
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
  await database.query(
   "INSERT INTO branches(id,tenant_id,code,name,status,created_at,updated_at) VALUES('branch-2','tenant-1','CAB2','Cabang Kedua','active','2026-12-18','2026-12-18') RETURNING id;");
 }
 const owner={userId:"owner-1",tenantId:"tenant-1"};

 it("creates a branch and warehouse atomically and scopes staff access",async()=>{
  await createDatabase();
  const input={...owner,branchId:"branch-1",code:"sok",name:"Sokaraja",address:"Jl. Uji 2",phone:"08123456789"};
  const {id}=await createLocalBranch(database!,input);
  expect(await database!.query("SELECT code,is_default FROM warehouses WHERE branch_id=?",[id])).toEqual([{code:"GD-SOK",is_default:1}]);
  expect(await database!.query("SELECT address,phone FROM branches WHERE id=?",[id])).toEqual([{address:"Jl. Uji 2",phone:"08123456789"}]);
  expect(await accessibleBranches(database!,owner.userId,owner.tenantId)).toHaveLength(3);
  await expect(createLocalBranch(database!,input)).rejects.toThrow(/digunakan/);
  await database!.exec("UPDATE tenant_users SET all_branches=0");
  expect((await accessibleBranches(database!,owner.userId,owner.tenantId)).map(b=>b.id)).not.toContain("branch-2");
  await expect(createLocalBranch(database!,{...input,code:"ERR",branchId:"branch-2"})).rejects.toThrow(/akses/);
  expect(await database!.query("SELECT id FROM branches WHERE code='ERR'")).toEqual([]);
 });

 it("lists branches and the protected owner role",async()=>{
  await createDatabase();
  expect(await listLocalTeamBranches(database!,owner)).toHaveLength(2);
  const roles=await listLocalTeamRoles(database!,owner);
  expect(roles).toHaveLength(5);
  expect(roles.map(role=>role.code).sort()).toEqual(["admin","cashier","owner","supervisor","warehouse"]);
  expect(roles.find(role=>role.code==="cashier")?.permissions).toContain("sales.create");
  expect(roles.find(role=>role.code==="cashier")?.permissions).not.toContain("roles.manage");
  expect(await listLocalTeamRoles(database!,owner)).toEqual(roles);
  expect(roles[0]).toMatchObject({id:"role-owner",isSystem:true,memberCount:1});
  expect(roles[0]!.permissions).toContain("users.manage");
 });

 it("creates and updates custom roles with only known permissions",async()=>{
  await createDatabase();
  const role=await saveLocalTeamRole(database!,{...owner,name:"Kasir",description:"Akses kasir",permissions:["pos.access","sales.create","sales.view"]});
  expect(role.created).toBe(true);
  expect(await database!.query("SELECT code,name FROM roles WHERE id=?;",[role.id])).toHaveLength(1);
  expect(await listLocalTeamRoles(database!,owner)).toEqual(expect.arrayContaining([
   expect.objectContaining({id:role.id,name:"Kasir",permissions:["pos.access","sales.create","sales.view"],memberCount:0}),
  ]));
  await saveLocalTeamRole(database!,{...owner,id:role.id,name:"Kasir Senior",permissions:["pos.access","sales.create","sales.view","sales.discount"]});
  expect(await database!.query("SELECT name FROM roles WHERE id=?;",[role.id])).toEqual([{name:"Kasir Senior"}]);
  await expect(saveLocalTeamRole(database!,{...owner,id:"role-owner",name:"Owner diubah",permissions:[]}))
   .rejects.toThrow(/bawaan tidak dapat diubah/);
  await expect(saveLocalTeamRole(database!,{...owner,name:"Tidak valid",permissions:["platform.root" as never]}))
   .rejects.toThrow(/hak akses peran tidak valid/);
 });

 it("creates staff, enforces branch assignments, and disables access",async()=>{
  await createDatabase();
  const role=await saveLocalTeamRole(database!,{...owner,name:"Kasir",permissions:["pos.access","sales.create"]});
  const staff=await saveLocalTeamStaff(database!,{
   ...owner,username:"kasir.01",fullName:"Kasir Satu",passwordHash:"staff-password-hash",roleId:role.id,
   branchIds:["branch-1"],allBranches:false,
  });
  expect(staff.created).toBe(true);
  expect(await listLocalTeamStaff(database!,owner)).toEqual(expect.arrayContaining([
   expect.objectContaining({id:staff.id,username:"kasir.01",roleName:"Kasir",status:"active",branchIds:["branch-1"]}),
  ]));
  await saveLocalTeamStaff(database!,{
   ...owner,id:staff.id,username:"kasir.01",fullName:"Kasir Satu",roleId:role.id,branchIds:["branch-1","branch-2"],
   status:"disabled",passwordHash:"new-password-hash",
  });
  expect(await database!.query("SELECT status,password_hash FROM profiles WHERE id=?;",[staff.id]))
   .toEqual([{status:"disabled",password_hash:"new-password-hash"}]);
  expect(await database!.query("SELECT status FROM tenant_users WHERE user_id=?;",[staff.id]))
   .toEqual([{status:"disabled"}]);
  expect(await database!.query("SELECT branch_id FROM tenant_user_branches WHERE tenant_user_id=(SELECT id FROM tenant_users WHERE user_id=? ) ORDER BY branch_id;",[staff.id]))
   .toEqual([{branch_id:"branch-1"},{branch_id:"branch-2"}]);
 });

 it("rejects invalid staff roles, branches, username, and owner promotion",async()=>{
  await createDatabase();
  await expect(saveLocalTeamStaff(database!,{...owner,username:"x",fullName:"Staf",roleId:"role-owner",branchIds:["branch-1"],passwordHash:"hash"}))
   .rejects.toThrow(/Username harus/);
  await expect(saveLocalTeamStaff(database!,{...owner,username:"staf.01",fullName:"Staf",roleId:"role-owner",branchIds:["branch-1"],passwordHash:"hash"}))
   .rejects.toThrow(/Peran pemilik/);
  const role=await saveLocalTeamRole(database!,{...owner,name:"Kasir",permissions:["pos.access"]});
  await expect(saveLocalTeamStaff(database!,{...owner,username:"staf.01",fullName:"Staf",roleId:role.id,branchIds:["branch-unknown"],passwordHash:"hash"}))
   .rejects.toThrow(/tidak ditemukan atau tidak aktif/);
  await expect(saveLocalTeamStaff(database!,{...owner,username:"staf.01",fullName:"Staf",roleId:role.id,branchIds:[]}))
   .rejects.toThrow(/Kata sandi awal/);
 });

 it("requires explicit user and role management permissions",async()=>{
  await createDatabase();
  await expect(listLocalTeamStaff(database!,{userId:"unknown",tenantId:"tenant-1"}))
   .rejects.toThrow(/tidak memiliki akses aktif/);
 });
});
