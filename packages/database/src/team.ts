import { PERMISSIONS, isPermission, type Permission } from "../../domain/src/permissions";
import { assertLocalAuthorization } from "./authorization";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalTeamRole {
  id:string; code:string; name:string; description:string|null; isSystem:boolean;
  permissions:Permission[]; memberCount:number;
}
export interface LocalTeamStaff {
  id:string; username:string; fullName:string; phone:string|null; status:"active"|"disabled";
  roleId:string; roleName:string; allBranches:boolean; branchIds:string[]; createdAt:string; lastLoginAt:string|null;
}
export interface LocalTeamBranch { id:string; code:string; name:string; status:"active"|"inactive" }

export async function listLocalTeamRoles(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string},
):Promise<LocalTeamRole[]>{
  const auth=await assertLocalAuthorization(database,{...input,permission:"roles.manage"});
  if(!auth.isOwner)throw new Error("Pengelolaan staf dan hak akses saat ini hanya dapat dilakukan pemilik usaha.");
  // Backfill missing editable staff roles without changing existing permissions.
  await database.transaction(async()=>{
    const defaults: {code:string;name:string;permissions:Permission[]}[]=[
      {code:"cashier",name:"Kasir",permissions:["dashboard.view","pos.access","sales.create","sales.view","products.view","customers.view","customers.create","cash.manage"]},
      {code:"warehouse",name:"Gudang",permissions:["dashboard.view","products.view","inventory.view","inventory.manage","purchases.view","purchases.manage"]},
      {code:"supervisor",name:"Supervisor",permissions:["dashboard.view","pos.access","sales.create","sales.view","sales.discount","sales.void","sales.return","products.view","inventory.view","customers.view","cash.manage","reports.view"]},
      {code:"admin",name:"Admin",permissions:PERMISSIONS.filter(p=>!["users.manage","roles.manage","settings.manage","branches.manage"].includes(p))}
    ];
    for(const role of defaults){
      const existing=await database.query<{id:string}>("SELECT id FROM roles WHERE tenant_id=? AND code=? LIMIT 1;",[input.tenantId,role.code]);
      if(existing.length)continue;
      const id=crypto.randomUUID(),now=new Date().toISOString();
      await database.query("INSERT INTO roles(id,tenant_id,code,name,description,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,?,0,0,?,?);",[id,input.tenantId,role.code,role.name,"Peran staf bawaan",now,now]);
      for(const permission of role.permissions)
        await database.query("INSERT INTO role_permissions(tenant_id,role_id,permission_code) VALUES(?,?,?);",[input.tenantId,id,permission]);
    }
  });
  const rows=await database.query<{id:string;code:string;name:string;description:string|null;is_system:number;member_count:number}>(
    `SELECT r.id,r.code,r.name,r.description,r.is_system,
      (SELECT COUNT(*) FROM tenant_users tu WHERE tu.tenant_id=r.tenant_id AND tu.role_id=r.id AND tu.status='active') AS member_count
     FROM roles r WHERE r.tenant_id=? ORDER BY r.is_owner DESC,r.is_system DESC,r.name COLLATE NOCASE;`,[input.tenantId]);
  const result:LocalTeamRole[]=[];
  for(const row of rows){
    const permissionRows=await database.query<{permission_code:string}>(
      "SELECT permission_code FROM role_permissions WHERE tenant_id=? AND role_id=? ORDER BY permission_code;",
      [input.tenantId,row.id]);
    result.push({id:row.id,code:row.code,name:row.name,description:row.description,isSystem:row.is_system===1,
      permissions:permissionRows.map(item=>item.permission_code).filter(isPermission),memberCount:Number(row.member_count)});
  }
  return result;
}

export async function saveLocalTeamRole(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;id?:string|null;name:string;description?:string|null;permissions:Permission[];now?:string},
):Promise<{id:string;created:boolean}>{
  const name=input.name.trim(),description=input.description?.trim()||null,now=input.now??new Date().toISOString();
  if(name.length<2||name.length>80)throw new Error("Nama peran harus 2–80 karakter.");
  if(input.permissions.length>PERMISSIONS.length||new Set(input.permissions).size!==input.permissions.length||
    input.permissions.some(code=>!isPermission(code)))throw new Error("Daftar hak akses peran tidak valid.");
  return database.transaction(async()=>{
    const auth=await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"roles.manage"});
    if(!auth.isOwner)throw new Error("Pengelolaan staf dan hak akses saat ini hanya dapat dilakukan pemilik usaha.");
    if(input.id){
      const existing=(await database.query<{id:string;is_owner:number;is_system:number}>(
        "SELECT id,is_owner,is_system FROM roles WHERE tenant_id=? AND id=? LIMIT 1;",[input.tenantId,input.id]))[0];
      if(!existing)throw new Error("Peran tidak ditemukan.");
      if(existing.is_owner===1||existing.is_system===1)throw new Error("Peran bawaan tidak dapat diubah.");
      await database.query("UPDATE roles SET name=?,description=?,updated_at=? WHERE tenant_id=? AND id=? RETURNING id;",
        [name,description,now,input.tenantId,input.id]);
      await database.query("DELETE FROM role_permissions WHERE tenant_id=? AND role_id=?;",[input.tenantId,input.id]);
      for(const permission of input.permissions)await database.query(
        "INSERT INTO role_permissions(tenant_id,role_id,permission_code) VALUES(?,?,?) RETURNING role_id;",
        [input.tenantId,input.id,permission]);
      return{id:input.id,created:false};
    }
    const codeBase=name.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,32);
    const code=(codeBase||"peran")+"-"+Math.random().toString(36).slice(2,7);
    const id=crypto.randomUUID();
    await database.query(
      "INSERT INTO roles(id,tenant_id,code,name,description,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,?,0,0,?,?) RETURNING id;",
      [id,input.tenantId,code,name,description,now,now]);
    for(const permission of input.permissions)await database.query(
      "INSERT INTO role_permissions(tenant_id,role_id,permission_code) VALUES(?,?,?) RETURNING role_id;",
      [input.tenantId,id,permission]);
    return{id,created:true};
  });
}

export async function listLocalTeamStaff(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string},
):Promise<LocalTeamStaff[]>{
  const auth=await assertLocalAuthorization(database,{...input,permission:"users.manage"});
  if(!auth.isOwner)throw new Error("Pengelolaan staf dan hak akses saat ini hanya dapat dilakukan pemilik usaha.");
  const rows=await database.query<{id:string;username:string;full_name:string;phone:string|null;profile_status:string;membership_status:string;
    role_id:string;role_name:string;all_branches:number;created_at:string;last_login_at:string|null;tenant_user_id:string}>(
    `SELECT p.id,p.username,p.full_name,p.phone,p.status AS profile_status,tu.status AS membership_status,
      r.id AS role_id,r.name AS role_name,tu.all_branches,tu.created_at,p.last_login_at,tu.id AS tenant_user_id
     FROM tenant_users tu JOIN profiles p ON p.id=tu.user_id
     JOIN roles r ON r.tenant_id=tu.tenant_id AND r.id=tu.role_id
     WHERE tu.tenant_id=? ORDER BY r.is_owner DESC,p.full_name COLLATE NOCASE;`,[input.tenantId]);
  const result:LocalTeamStaff[]=[];
  for(const row of rows){
    const assignments=await database.query<{branch_id:string}>(
      "SELECT branch_id FROM tenant_user_branches WHERE tenant_id=? AND tenant_user_id=? ORDER BY branch_id;",
      [input.tenantId,row.tenant_user_id]);
    result.push({id:row.id,username:row.username,fullName:row.full_name,phone:row.phone,
      status:row.profile_status==="active"&&row.membership_status==="active"?"active":"disabled",
      roleId:row.role_id,roleName:row.role_name,allBranches:row.all_branches===1,
      branchIds:assignments.map(item=>item.branch_id),createdAt:row.created_at,lastLoginAt:row.last_login_at});
  }
  return result;
}

export async function listLocalTeamBranches(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string},
):Promise<LocalTeamBranch[]>{
 const auth=await assertLocalAuthorization(database,{...input,permission:"users.manage"});
 if(!auth.isOwner)throw new Error("Pengelolaan staf dan hak akses saat ini hanya dapat dilakukan pemilik usaha.");
 const rows=await database.query<{id:string;code:string;name:string;status:string}>(
  "SELECT id,code,name,status FROM branches WHERE tenant_id=? ORDER BY status DESC,name COLLATE NOCASE;",[input.tenantId]);
 return rows.map(row=>({...row,status:row.status as "active"|"inactive"}));
}

export async function saveLocalTeamStaff(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;id?:string|null;username:string;fullName:string;phone?:string|null;
  passwordHash?:string|null;roleId:string;branchIds:string[];allBranches?:boolean;status?:"active"|"disabled";now?:string},
):Promise<{id:string;created:boolean}>{
 const username=input.username.trim().toLowerCase(),fullName=input.fullName.trim(),phone=input.phone?.trim()||null,now=input.now??new Date().toISOString();
 if(!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(username))throw new Error("Username harus 3–60 karakter dan hanya berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung.");
 if(fullName.length<2||fullName.length>120)throw new Error("Nama staf harus 2–120 karakter.");
 if(phone&& (phone.length<6||phone.length>20))throw new Error("Nomor telepon harus 6–20 karakter.");
 const initialPasswordHash=input.passwordHash;
 if(!input.id&&!initialPasswordHash)throw new Error("Kata sandi awal wajib diisi.");
 if(input.passwordHash&&input.passwordHash.length>256)throw new Error("Hash kata sandi tidak valid.");
 const branchIds=[...new Set(input.branchIds)];
 if(branchIds.length===0)throw new Error("Pilih minimal satu cabang untuk staf.");
 return database.transaction(async()=>{
  const auth=await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"users.manage"});
  if(!auth.isOwner)throw new Error("Pengelolaan staf dan hak akses saat ini hanya dapat dilakukan pemilik usaha.");
  const role=(await database.query<{id:string;is_owner:number}>(
   "SELECT id,is_owner FROM roles WHERE tenant_id=? AND id=? LIMIT 1;",[input.tenantId,input.roleId]))[0];
  if(!role)throw new Error("Peran tidak ditemukan pada usaha ini.");
  if(role.is_owner===1)throw new Error("Peran pemilik tidak dapat diberikan kepada staf.");
  const validBranches=await database.query<{id:string}>(
   `SELECT id FROM branches WHERE tenant_id=? AND status='active' AND id IN (${branchIds.map(()=>"?").join(",")});`,
   [input.tenantId,...branchIds]);
  if(validBranches.length!==branchIds.length)throw new Error("Satu atau beberapa cabang tidak ditemukan atau tidak aktif.");
  const id=input.id??crypto.randomUUID(),created=!input.id;
  if(created){
   await database.query(
    "INSERT INTO profiles(id,username,full_name,phone,password_hash,status,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?) RETURNING id;",
    [id,username,fullName,phone,initialPasswordHash!,now,now]);
   const tenantUserId=crypto.randomUUID();
   await database.query(
    "INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) RETURNING id;",
    [tenantUserId,input.tenantId,id,input.roleId,input.status??"active",input.allBranches?1:0,now,now]);
   for(const branchId of branchIds)await database.query(
    "INSERT INTO tenant_user_branches(tenant_id,tenant_user_id,branch_id) VALUES(?,?,?) RETURNING tenant_user_id;",
    [input.tenantId,tenantUserId,branchId]);
  }else{
   if(id===input.userId)throw new Error("Akun yang sedang digunakan tidak dapat diubah melalui pengelolaan staf.");
   const existing=(await database.query<{tenant_user_id:string;is_owner:number}>(
    `SELECT tu.id AS tenant_user_id,r.is_owner FROM tenant_users tu
     JOIN roles r ON r.tenant_id=tu.tenant_id AND r.id=tu.role_id
     WHERE tu.tenant_id=? AND tu.user_id=? LIMIT 1;`,[input.tenantId,id]))[0];
   if(!existing)throw new Error("Staf tidak ditemukan.");
   if(existing.is_owner===1)throw new Error("Akun pemilik tidak dapat diubah dari pengelolaan staf.");
   await database.query(
    "UPDATE profiles SET username=?,full_name=?,phone=?,status=?,updated_at=? WHERE id=? RETURNING id;",
    [username,fullName,phone,input.status??"active",now,id]);
   if(input.passwordHash)await database.query("UPDATE profiles SET password_hash=?,updated_at=? WHERE id=? RETURNING id;",[input.passwordHash,now,id]);
   await database.query(
    "UPDATE tenant_users SET role_id=?,status=?,all_branches=?,updated_at=? WHERE tenant_id=? AND id=? RETURNING id;",
    [input.roleId,input.status??"active",input.allBranches?1:0,now,input.tenantId,existing.tenant_user_id]);
   await database.query("DELETE FROM tenant_user_branches WHERE tenant_id=? AND tenant_user_id=?;",[input.tenantId,existing.tenant_user_id]);
   for(const branchId of branchIds)await database.query(
    "INSERT INTO tenant_user_branches(tenant_id,tenant_user_id,branch_id) VALUES(?,?,?) RETURNING tenant_user_id;",
    [input.tenantId,existing.tenant_user_id,branchId]);
  }
  return{id,created};
 });
}

export async function accessibleBranches(db:SqliteMigrationAdapter, userId:string, tenantId:string) {
  return db.query<{id:string;code:string;name:string}>(
    `SELECT b.id,b.code,b.name FROM tenant_users tu
     JOIN profiles p ON p.id=tu.user_id JOIN tenants t ON t.id=tu.tenant_id
     JOIN branches b ON b.tenant_id=tu.tenant_id
     WHERE tu.user_id=? AND tu.tenant_id=? AND tu.status='active' AND p.status='active'
       AND t.status='active' AND b.status='active' AND (tu.all_branches=1 OR EXISTS(
         SELECT 1 FROM tenant_user_branches a WHERE a.tenant_id=b.tenant_id
          AND a.tenant_user_id=tu.id AND a.branch_id=b.id))
     ORDER BY b.name,b.code`, [userId,tenantId]);
}

export async function createLocalBranch(db:SqliteMigrationAdapter,input:{
  userId:string;tenantId:string;branchId:string;code:string;name:string;address?:string;phone?:string;
}) {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim(), address = input.address?.trim() || null, phone = input.phone?.trim() || null;
  if ((address?.length??0) > 300 || (phone?.length??0) > 30) throw new Error("Alamat maksimal 300 dan telepon maksimal 30 karakter.");
  if (!/^[A-Z0-9-]{1,12}$/.test(code) || name.length < 2 || name.length > 120)
    throw new Error("Gunakan kode cabang 1–12 huruf, angka atau tanda hubung dan nama 2–120 karakter.");
  return db.transaction(async () => {
    const auth = await assertLocalAuthorization(db,{...input,permission:"branches.manage"});
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    if ((await db.query("SELECT id FROM branches WHERE tenant_id=? AND code=?",[input.tenantId,code])).length)
      throw new Error("Kode cabang sudah digunakan.");
    await db.query("INSERT INTO branches(id,tenant_id,code,name,address,phone,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
      [id,input.tenantId,code,name,address,phone,now,now]);
    await db.query("INSERT INTO warehouses(id,tenant_id,branch_id,code,name,is_default,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)",
      [crypto.randomUUID(),input.tenantId,id,"GD-"+code,"Gudang "+name,now,now]);
    await db.query("INSERT INTO tenant_user_branches(tenant_id,tenant_user_id,branch_id) VALUES(?,?,?)",
      [input.tenantId,auth.tenantUserId,id]);
    return {id};
  });
}
