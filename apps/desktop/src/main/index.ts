import { startDiagnostics } from "./diagnostics";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import ExcelJS from "exceljs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import {
  registerDesktopIpc,
  type DesktopIpcMainPort,
} from "../../../../packages/database/src/desktop-ipc";
import { NodeSqliteAdapter } from "../../../../packages/database/src/node-sqlite";
import { applyMigrations, type SqliteMigrationAdapter } from "../../../../packages/database/src/migrations";
import { readSqliteMigrations } from "../../../../packages/database/src/migration-files";
import { DailyBackups } from "../../../../packages/database/src/daily-backup";
import { restoreDatabaseFile } from "../../../../packages/database/src/restore";
import { hashLocalPassword, hashLocalPin, verifyLocalPin } from "../../../../packages/database/src/credentials";
import { getLocalRecoveryRecord, recordLocalRecoveryFailure, resetLocalCredentials } from "../../../../packages/database/src/recovery";
import { authenticateLocalUser } from "../../../../packages/database/src/auth";
import { isBizniInitialized, setupLocalBusiness } from "../../../../packages/database/src/setup";
import { getLocalBusinessSettings, saveLocalBusinessSettings } from "../../../../packages/database/src/business-settings";
import { listLocalManagedPaymentMethods, saveLocalManagedPaymentMethod, type LocalPaymentMethodType } from "../../../../packages/database/src/payment-settings";
import { assertLocalAuthorization } from "../../../../packages/database/src/authorization";
import { listLocalProducts, getLocalProduct, getLocalProductOptions, saveLocalProduct, archiveLocalProduct, type LocalProductInput } from "../../../../packages/database/src/products";
import { previewProductImport, type ProductImportMapping, type ProductImportRecord } from "../../../../packages/database/src/product-import";
import { getLocalPosCatalog, getLocalPosPaymentMethods, getLocalPosTaxConfig, checkoutLocalSale } from "../../../../packages/database/src/pos";
import { listLocalSuspendedCarts, saveLocalSuspendedCart, deleteLocalSuspendedCart } from "../../../../packages/database/src/suspended-carts";
import { getLocalCashSession, listLocalCashSessionHistory, listLocalCashSessionMovements, reviewLocalCashReconciliation, openLocalCashSession, closeLocalCashSession, recordLocalCashMovement } from "../../../../packages/database/src/cash";
import { listLocalInventory, listLocalInventoryMovements, adjustLocalStock } from "../../../../packages/database/src/inventory";
import { createLocalStocktake, getLocalStocktake, saveLocalStocktakeCounts, finalizeLocalStocktake, listLocalStocktakes, cancelLocalStocktake } from "../../../../packages/database/src/stocktake";
import { listLocalWarehouses, listLocalWarehouseInventory, createLocalWarehouse, listLocalStockTransfers, createLocalStockTransfer, getLocalStockTransfer, dispatchLocalStockTransfer, receiveLocalStockTransfer, cancelLocalStockTransfer } from "../../../../packages/database/src/stock-transfer";
import { listLocalSuppliers, saveLocalSupplier, archiveLocalSupplier, listLocalPurchases, getLocalPurchase, createLocalPurchaseOrder, receiveLocalPurchase, payLocalSupplier, returnLocalPurchase } from "../../../../packages/database/src/purchasing";
import { listLocalCustomers, listLocalPosCustomers, saveLocalCustomer, listLocalCustomerSaleHistory, type LocalCustomerInput } from "../../../../packages/database/src/customers";
import { listLocalSales, getLocalSaleDetail, processLocalSaleReturn } from "../../../../packages/database/src/sales";
import { listLocalTeamRoles, listLocalTeamStaff, listLocalTeamBranches, saveLocalTeamRole, saveLocalTeamStaff } from "../../../../packages/database/src/team";
import { getLocalReportData } from "../../../../packages/database/src/reports";
import { listLocalReceivables, getLocalReceivableDetail, listLocalReceivablePaymentMethods } from "../../../../packages/database/src/receivables";
import {saveMaster,saveProfile,dashboardWeek,updateBranch} from "../../../../packages/database/src/store-tools";
import { accessibleBranches,createLocalBranch } from "../../../../packages/database/src/team";
import { collectLocalReceivable, voidLocalSale } from "../../../../packages/database/src/settlements";
import { listLocalMemberships, saveLocalMembership, getLocalLoyaltyRules, saveLocalLoyaltyRules, listLocalCustomerLoyaltyHistory, redeemLocalCustomerPoints, expireLocalLoyaltyPoints } from "../../../../packages/database/src/loyalty";

const currentDirectory = fileURLToPath(new URL(".", import.meta.url));
import {ShopLan,addresses,lanCall,parsePair,type Pair} from "../../../../packages/database/src/shop-lan";
import {licenseHolder,type LicenseStatus} from "../../../../packages/database/src/offline-license";
declare const __BIZNI_ISSUER__:string;
const lan=new ShopLan();
let remote:Pair|undefined;
function stopLinks(){lan.stop();remote=undefined;}
async function licenseStatus(activate=false):Promise<LicenseStatus>{
 const root=app.getPath("userData"),file=join(root,"installation-id"),target=join(root,"lifetime.bizni-license");
 let installation:string;
 try{installation=await readFile(file,"utf8");}
 catch(e){
  if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;
  installation=randomUUID();await writeFile(file,installation,{flag:"wx"});
 }
 const issuer=__BIZNI_ISSUER__;
 let holder:string|null=null;
 if(issuer){
  if(activate&&mainWindow){
   const choice=await dialog.showOpenDialog(mainWindow,{title:"Aktifkan lisensi permanen",properties:["openFile"],filters:[{name:"Lisensi Bizni",extensions:["bizni-license"]}]});
   const selected=choice.filePaths[0];
   if(!selected)throw Error("Aktivasi dibatalkan.");
   const raw=await readFile(selected,"utf8");
   holder=licenseHolder(raw,installation,issuer);
   const temp=target+"."+randomUUID();
   await writeFile(temp,raw,{flag:"wx",mode:0o600});await rename(temp,target);
  }else{
   try{holder=licenseHolder(await readFile(target,"utf8"),installation,issuer);}catch{holder=null;}
  }
 }
 return {installation,commercial:!!issuer,holder};
}
async function ensureLicensed(){
 if(__BIZNI_ISSUER__&&!(await licenseStatus()).holder)throw Error("Aktifkan lisensi Bizni pada perangkat ini.");
}

let database: NodeSqliteAdapter | undefined;
let databaseStatus: "starting" | "ready" | "error" = "starting";
let mainWindow: BrowserWindow | undefined;

// A stalled Windows spooler must not hold settings or a paid receipt indefinitely.
// A timeout does not cancel a submitted job. Never enqueue a duplicate automatically.
async function printerDeadline<T>(operation: Promise<T>, timeoutMs = 12000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Printer belum merespons. Periksa antrean printer sebelum mencetak ulang.")), timeoutMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
let disposeIpc: (() => void) | undefined;

interface LocalSession {
  user: { id: string; username: string; fullName: string };
  tenantId: string;
  branchId: string;
  businessName: string;
  branchName: string;
}
let localSession: LocalSession | null = null;
let lastProductImportSource: { headers: string[]; rows: Array<Record<string, string | number | null>> } | null = null;
const loginFailures = new Map<string, { count: number; firstAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;


interface RecoveryFile {
  format: "bizni-recovery-v1";
  username: string;
  userId: string;
  secret: string;
}
function recoverySecretHash(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}
async function saveRecoveryFile(username: string, userId: string, secret: string): Promise<void> {
  if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Simpan file pemulihan darurat Bizni",
    defaultPath: `Bizni-${username.replace(/[^a-z0-9_-]/gi, "_")}-recovery.bizni-recovery`,
    buttonLabel: "Simpan file pemulihan",
    filters: [{ name: "File Pemulihan Bizni", extensions: ["bizni-recovery"] }],
  });
  if (result.canceled || !result.filePath) throw new Error("Penyimpanan file pemulihan dibatalkan. Setup/pemulihan tidak dilanjutkan.");
  const file: RecoveryFile = { format: "bizni-recovery-v1", username, userId, secret };
  await writeFile(result.filePath, JSON.stringify(file, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
}
async function chooseRecoveryFile(): Promise<RecoveryFile> {
  if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Pilih file pemulihan darurat Bizni",
    properties: ["openFile"],
    filters: [{ name: "File Pemulihan Bizni", extensions: ["bizni-recovery"] }],
  });
  if (result.canceled || !result.filePaths[0]) throw new Error("Pemilihan file pemulihan dibatalkan.");
  let parsed: unknown;
  try { parsed = JSON.parse(await readFile(result.filePaths[0], "utf8")); }
  catch { throw new Error("File pemulihan tidak dapat dibaca atau formatnya rusak."); }
  if (!parsed || typeof parsed !== "object") throw new Error("Format file pemulihan tidak valid.");
  const file = parsed as Record<string, unknown>;
  if (file.format !== "bizni-recovery-v1" || typeof file.username !== "string" ||
      typeof file.userId !== "string" || typeof file.secret !== "string" ||
      !/^[0-9a-f]{64}$/i.test(file.secret)) {
    throw new Error("Format file pemulihan tidak valid.");
  }
  return file as unknown as RecoveryFile;
}

let backups: DailyBackups;
function localDatabasePath(): string {
  return join(app.getPath("userData"), "bizni.sqlite");
}

function migrationDirectory(): string {
  if (app.isPackaged) return join(process.resourcesPath, "sqlite", "migrations");
  return resolve(currentDirectory, "../../../../packages/database/sqlite/migrations");
}

async function initializeLocalDatabase(): Promise<void> {
  const candidate = new NodeSqliteAdapter(localDatabasePath());
  database = candidate;
  databaseStatus = "starting";
  try {
    const migrations = await readSqliteMigrations(migrationDirectory());
    await applyMigrations(candidate, migrations);
    databaseStatus = "ready";
  } catch (error) {
    // A failed migration must not leave an open SQLite handle behind. This is
    // especially important on Windows, where the handle can block restore/rollback.
    try { candidate.close(); } catch { /* preserve the initialization error */ }
    if (database === candidate) database = undefined;
    databaseStatus = "error";
    throw error;
  }
}

async function validateLocalBackup(path: string): Promise<number> {
  const candidate = new NodeSqliteAdapter(path, { readOnly: true });
  try {
    const integrity = await candidate.query<{ integrity_check: string }>("PRAGMA integrity_check;");
    if (integrity.length !== 1 || integrity[0]?.integrity_check !== "ok") {
      throw new Error("File backup rusak: pemeriksaan integritas SQLite gagal.");
    }
    const versions = await candidate.query<{ schemaVersion: number | null }>(
      "SELECT MAX(version) AS schemaVersion FROM schema_migrations;",
    );
    const version = Number(versions[0]?.schemaVersion ?? 0);
    if (!Number.isSafeInteger(version) || version < 1) throw new Error("File bukan backup database Bizni yang valid.");
    const migrations = await readSqliteMigrations(migrationDirectory());
    const latestVersion = migrations.at(-1)?.version ?? 0;
    if (version > latestVersion) throw new Error("Backup dibuat dengan versi Bizni yang lebih baru. Perbarui aplikasi sebelum memulihkan.");
    const violations = await candidate.query<Record<string, unknown>>("PRAGMA foreign_key_check;");
    if (violations.length) throw new Error("File backup memiliki relasi data yang tidak konsisten.");
    return version;
  } finally {
    candidate.close();
  }
}

function requireDatabase(): NodeSqliteAdapter {
  if (!database || databaseStatus !== "ready") throw new Error("Database lokal belum siap.");
  return database;
}

function inputObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Payload tidak valid.");
  return value as Record<string, unknown>;
}
function requiredText(value: unknown, label: string, min = 1, max = 120): string {
  if (typeof value !== "string") throw new Error(`${label} tidak valid.`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) throw new Error(`${label} harus ${min}–${max} karakter.`);
  return normalized;
}
function sessionOutput() {
  if (!localSession) return { authenticated: false as const };
  return {
    authenticated: true as const,
    user: localSession.user,
    businessName: localSession.businessName,
    branchName: localSession.branchName, branchId: localSession.branchId,
  };
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiters = [",", ";", "\t"];
  const counts = delimiters.map(delimiter => {
    let count = 0, insideQuotes = false;
    for (let index = 0; index < firstLine.length; index += 1) {
      const character = firstLine[index]!;
      if (character === '"' && firstLine[index + 1] === '"') index += 1;
      else if (character === '"') insideQuotes = !insideQuotes;
      else if (!insideQuotes && character === delimiter) count += 1;
    }
    return count;
  });
  const delimiter = delimiters[counts.indexOf(Math.max(...counts))] ?? ",";
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ""; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows.filter(item => item.some(value => value.trim() !== ""));
}
async function chooseProductImportPreview() {
  if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
  const picked = await dialog.showOpenDialog(mainWindow, { title: "Pilih file daftar produk", properties: ["openFile"], filters: [{ name: "Excel atau CSV", extensions: ["xlsx", "xls", "csv"] }] });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const filePath = picked.filePaths[0], extension = filePath.toLowerCase().split(".").pop();
  let headers: string[] = []; let rows: Array<Record<string, string | number | null>> = [];
  if (extension === "csv") {
    const parsed = parseCsv(await readFile(filePath, "utf8")); headers = (parsed.shift() ?? []).map(value => value.trim());
    rows = parsed.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
  } else if (extension === "xlsx" || extension === "xls") {
    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.readFile(filePath); }
    catch { throw new Error("File .xls ini bukan format Excel modern yang kompatibel. Buka di Excel/LibreOffice lalu simpan sebagai .xlsx atau CSV."); }
    const sheet = workbook.worksheets[0]; if (!sheet) throw new Error("File Excel tidak memiliki sheet.");
    headers = Array.from({ length: sheet.columnCount }, (_, index) => sheet.getCell(1, index + 1).text.trim());
    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const sourceRow = sheet.getRow(rowNumber); const record: Record<string, string | number | null> = {};
      headers.forEach((header, index) => { const cell = sourceRow.getCell(index + 1); const raw = cell.value;
        record[header] = cell.text?.trim() || (typeof raw === "number" ? raw : raw == null ? "" : String(raw)); });
      rows.push(record);
    }
  } else throw new Error("Format file belum didukung. Gunakan Excel (.xlsx/.xls) atau CSV.");
  if (rows.length > 20000) throw new Error("Maksimal 20.000 baris per proses impor.");
  lastProductImportSource = { headers: [...headers], rows };
  return previewProductImport(headers, rows);
}

let diagnostics: ReturnType<typeof startDiagnostics>;
function registerApplicationIpc(): void {
  const port: DesktopIpcMainPort = {
    handle(channel, listener) {
      ipcMain.handle(channel, (event, input) => diagnostics.observe(channel,()=>listener({ sender: event.sender }, input)));
    },
    removeHandler(channel) { ipcMain.removeHandler(channel); },
  };

  disposeIpc = registerDesktopIpc(port, {
    "app:export-diagnostics": async () => {
      if(!localSession || !mainWindow) throw Error("Silakan masuk untuk menyimpan log.");
      const target=await dialog.showSaveDialog(mainWindow,{title:"Simpan log diagnostik",defaultPath:"Bizni-log-"+Date.now()+".txt",filters:[{name:"Log Bizni",extensions:["txt"]}]});
      if(target.canceled || !target.filePath) return false;
      if(!target.filePath.toLowerCase().endsWith(".txt")) throw Error("Pilih file .txt baru.");
      await writeFile(target.filePath,await diagnostics.snapshot(),{flag:"wx"});
      return true;
    },
    "app:get-version": () => ({ version: app.getVersion(), platform: process.platform }),
    "shop:license": async action=>{
      if(action!=="import"&&action!=="status")throw Error("Pilihan lisensi tidak valid.");
      return licenseStatus(action==="import");
    },
    "shop:lan":async input=>{
      await ensureLicensed();
      if(!mainWindow||!input)throw Error("Jendela belum siap.");
      const session=localSession;
      if(input.action==="forget"){remote=undefined;return {};}
      if(input.action==="import"){
        const selection=await dialog.showOpenDialog(mainWindow,{title:"Pilih file koneksi dari pusat",properties:["openFile"],filters:[{name:"Bizni LAN",extensions:["json"]}]});
        const path=selection.filePaths[0];if(!path)throw Error("Koneksi dibatalkan.");
        const pair=parsePair(JSON.parse(await readFile(path,"utf8")));
        const result=await lanCall(pair,{action:"search",search:""});
        if(session!==localSession)throw Error("Sesi berubah.");
        remote=pair;return result;
      }
      if(input.action==="search"||input.action==="send"||input.action==="track"){
        if(!remote)throw Error("Hubungkan ke pusat terlebih dahulu.");
        return lanCall(remote,input);
      }
      if(!session)throw Error("Login sebagai pengelola untuk membuka pusat LAN.");
      const db=requireDatabase();
      const scope={userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,branchName:session.branchName};
      await assertLocalAuthorization(db,{...scope,permission:"settings.manage"});
      if(session!==localSession)throw Error("Sesi berubah.");
      if(input.action==="start"){
        if(input.host!=="127.0.0.1"&&!addresses().includes(input.host))throw Error("Alamat jaringan tidak tersedia.");
        await lan.start(input.host,db,scope,()=>localSession===session&&database===db);
      }else if(input.action==="stop")lan.stop();
      else if(input.action==="export"){
        const pair=lan.pair;if(!pair)throw Error("Pusat belum aktif.");
        const result=await dialog.showSaveDialog(mainWindow,{defaultPath:"Bizni.bizni-pair.json",title:"Simpan koneksi rahasia",filters:[{name:"Bizni LAN",extensions:["json"]}]});
        if(!result.filePath||result.canceled)throw Error("Penyimpanan dibatalkan.");
        if(pair!==lan.pair||!result.filePath.toLowerCase().endsWith(".json"))throw Error("Pilih nama baru berakhiran .json.");
        await writeFile(result.filePath,JSON.stringify(pair),{flag:"wx",mode:0o600});
      }else if(input.action!=="status")throw Error("Pilihan LAN tidak valid.");
      return {addresses:addresses(),host:lan.pair?.host,expires:lan.pair?.expires,client:!!remote};
    },
    "database:daily": async action => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengelola backup.");
      await assertLocalAuthorization(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        permission: "settings.manage", branchId: session.branchId,
      });
      if (action === "enable" || action === "disable") await backups.refresh(action);
      else if (action !== "status" && action !== "open") throw new Error("Pilihan backup tidak valid.");
      const status = await backups.status();
      if (action === "open" && await shell.openPath(backups.folder)) throw new Error("Folder backup tidak dapat dibuka.");
      return status;
    },
    "database:backup": () => backups.exclusive(async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuat backup.");
      const db = requireDatabase();
      await assertLocalAuthorization(db, {
        userId: session.user.id, tenantId: session.tenantId,
        permission: "settings.manage", branchId: session.branchId,
      });
      if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
      const result = await dialog.showSaveDialog(mainWindow, {
        title: "Buat backup database Bizni",
        defaultPath: "Bizni-backup-" + new Date().toISOString().slice(0, 10) + ".bizni-backup",
        buttonLabel: "Simpan backup",
        filters: [{ name: "Backup database Bizni", extensions: ["bizni-backup"] }],
      });
      if (result.canceled || !result.filePath) throw new Error("Pembuatan backup dibatalkan.");
      const destination = resolve(result.filePath);
      if (destination === resolve(localDatabasePath())) {
        throw new Error("Lokasi backup tidak boleh menimpa database Bizni yang sedang digunakan.");
      }
      const temporary = destination + "." + randomUUID() + ".tmp";
      const previous = destination + "." + randomUUID() + ".previous";
      let movedPrevious = false;
      try {
        await db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
        await db.exec("VACUUM INTO '" + temporary.replaceAll("'", "''") + "';");
        const schemaVersion = await validateLocalBackup(temporary);
        try { await rename(destination, previous); movedPrevious = true; }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(temporary, destination);
        if (movedPrevious) await rm(previous, { force: true }).catch(() => undefined);
        return { saved: true as const, schemaVersion };
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        if (movedPrevious) await rename(previous, destination).catch(() => undefined);
        throw error;
      }
    }),
    "database:restore": () => backups.exclusive(async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk memulihkan backup.");
      const db = requireDatabase();
      await assertLocalAuthorization(db, {
        userId: session.user.id, tenantId: session.tenantId,
        permission: "settings.manage", branchId: session.branchId,
      });
      if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
      const selected = await dialog.showOpenDialog(mainWindow, {
        title: "Pilih backup database Bizni",
        properties: ["openFile"],
        filters: [{ name: "Backup database Bizni", extensions: ["bizni-backup"] }],
      });
      if (selected.canceled || !selected.filePaths[0]) throw new Error("Pemulihan dibatalkan.");
      const source = resolve(selected.filePaths[0]);
      const target = localDatabasePath();
      if (source === resolve(target)) throw new Error("Pilih file backup, bukan database yang sedang digunakan.");
      const schemaVersion = await validateLocalBackup(source);
      await backups.beforeRestore();
      await db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      await restoreDatabaseFile(source, target, {
        validate: validateLocalBackup,
        closeDatabase: () => {
          db.close();
          database = undefined;
          databaseStatus = "starting";
          stopLinks(); localSession = null;
        },
        reopenDatabase: initializeLocalDatabase,
      });
      return { restored: true as const, schemaVersion };
    }),
    "database:get-status": async () => {
      if (!database || databaseStatus !== "ready") return { ready: false, schemaVersion: 0 };
      const rows = await database.query<{ schemaVersion: number | null }>(
        "SELECT MAX(version) AS schemaVersion FROM schema_migrations;",
      );
      return { ready: true, schemaVersion: Number(rows[0]?.schemaVersion ?? 0) };
    },
    "setup:get-status": async () => ({
      initialized: await isBizniInitialized(requireDatabase()),
    }),
    "settings:business-get": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka pengaturan usaha.");
      return getLocalBusinessSettings(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId });
    },
    "settings:payments-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengatur metode pembayaran.");
      return listLocalManagedPaymentMethods(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId });
    },
    "settings:payments-save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengatur metode pembayaran.");
      const value = inputObject(raw); const method = inputObject(value.method);
      const type = requiredText(method.type, "Jenis metode", 1, 20) as LocalPaymentMethodType;
      return saveLocalManagedPaymentMethod(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, method: {
        id: method.id == null ? null : requiredText(method.id, "ID metode", 1, 64),
        name: requiredText(method.name, "Nama metode", 1, 80), type,
        accountInfo: method.accountInfo == null ? null : requiredText(method.accountInfo, "Informasi rekening", 0, 160),
        isActive: method.isActive === true,
      }});
    },
    "settings:business-save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengubah pengaturan usaha.");
      const value = inputObject(raw);
      const settings = inputObject(value.settings);
      const saved = await saveLocalBusinessSettings(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        settings: {
          businessName: requiredText(settings.businessName, "Nama usaha", 2, 120),
          storeName: requiredText(settings.storeName, "Nama toko", 1, 120),
          address: settings.address == null ? null : requiredText(settings.address, "Alamat", 0, 500),
          whatsapp: settings.whatsapp == null ? null : requiredText(settings.whatsapp, "WhatsApp", 0, 20),
          email: settings.email == null ? null : requiredText(settings.email, "Email", 0, 254),
          allowNegativeStock:settings.allowNegativeStock===undefined?undefined:settings.allowNegativeStock===true,
          receiptHeader:settings.receiptHeader==null?undefined:requiredText(settings.receiptHeader,"Header",0,300),
          receiptFooter:settings.receiptFooter==null?undefined:requiredText(settings.receiptFooter,"Footer",0,300),
          barcodePrefix:settings.barcodePrefix==null?undefined:requiredText(settings.barcodePrefix,"Prefix",0,6),
          barcodeFormat:settings.barcodeFormat==null?undefined:requiredText(settings.barcodeFormat,"Format",1,10),
          taxEnabled: settings.taxEnabled === true, taxRateBp: Number(settings.taxRateBp),
          taxInclusive: settings.taxInclusive === true, taxLabel: requiredText(settings.taxLabel, "Label pajak", 1, 24),
          invoicePrefix: requiredText(settings.invoicePrefix, "Awalan nota", 1, 10),
          invoiceReset: settings.invoiceReset as "daily" | "monthly" | "yearly" | "never",
          allowCreditSales: settings.allowCreditSales === true, maxCashierDiscountBp: Number(settings.maxCashierDiscountBp),
        },
      });
      session.businessName = saved.businessName;
      return saved;
    },
    "dashboard:get-summary": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka dashboard.");
      const db = requireDatabase();
      await assertLocalAuthorization(db, {
        userId: session.user.id, tenantId: session.tenantId,
        permission: "dashboard.view", branchId: session.branchId,
      });
      const today = new Date(Date.now()+7*3600000).toISOString().slice(0,10);
      const start = new Date(today+"T00:00:00+07:00").toISOString();
      const end = new Date(Date.parse(start)+86400000).toISOString();
      const [sales, products, stock, recentSales] = await Promise.all([
        db.query<{ total: number; count: number }>(
          `SELECT COALESCE(SUM(grand_total), 0) AS total, COUNT(*) AS count
           FROM sales WHERE tenant_id = ? AND branch_id = ?
             AND status <> 'voided' AND created_at >= ? AND created_at < ?;`,
          [session.tenantId, session.branchId, start, end],
        ),
        db.query<{ count: number }>(
          `SELECT COUNT(DISTINCT p.id) AS count FROM products p
           JOIN product_variants pv ON pv.tenant_id = p.tenant_id AND pv.product_id = p.id
           LEFT JOIN branch_products bp ON bp.tenant_id = pv.tenant_id
             AND bp.variant_id = pv.id AND bp.branch_id = ?
           WHERE p.tenant_id = ? AND p.status = 'active' AND p.deleted_at IS NULL
             AND pv.status = 'active' AND pv.deleted_at IS NULL
             AND COALESCE(bp.is_available, 1) = 1;`,
          [session.branchId, session.tenantId],
        ),
        db.query<{ count: number }>(
          `SELECT COUNT(*) AS count FROM product_variants pv
           JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
           JOIN warehouses w ON w.tenant_id = pv.tenant_id AND w.branch_id = ?
             AND w.is_default = 1
           LEFT JOIN stock_balances sb ON sb.tenant_id = pv.tenant_id
             AND sb.variant_id = pv.id AND sb.warehouse_id = w.id
           WHERE pv.tenant_id = ? AND p.status = 'active' AND p.deleted_at IS NULL
             AND pv.status = 'active' AND pv.deleted_at IS NULL
             AND p.track_stock = 1 AND pv.min_stock_milli > 0
             AND COALESCE(sb.quantity_milli, 0) <= pv.min_stock_milli;`,
          [session.branchId, session.tenantId],
        ),
        db.query<{ invoice_number: string; grand_total: number; created_at: string; status: string }>(
          `SELECT invoice_number, grand_total, created_at, status FROM sales
           WHERE tenant_id = ? AND branch_id = ? ORDER BY created_at DESC LIMIT 5;`,
          [session.tenantId, session.branchId],
        ),
      ]);
      return {
        week:await dashboardWeek(db,session.tenantId,session.branchId,start,end),
        todaySales: Number(sales[0]?.total ?? 0),
        todayTransactions: Number(sales[0]?.count ?? 0),
        activeProducts: Number(products[0]?.count ?? 0),
        lowStockVariants: Number(stock[0]?.count ?? 0),
        recentSales: recentSales.map(row => ({
          invoiceNumber: row.invoice_number, grandTotal: Number(row.grand_total),
          createdAt: row.created_at, status: row.status,
        })),
      };
    },
    "cash:get-session": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka kasir.");
      return getLocalCashSession(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "cash:list-history": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat riwayat kas.");
      const value = raw == null ? {} : inputObject(raw);
      const startDate = value.startDate == null ? undefined : requiredText(value.startDate, "Tanggal awal", 10, 10);
      const endDate = value.endDate == null ? undefined : requiredText(value.endDate, "Tanggal akhir", 10, 10);
      return listLocalCashSessionHistory(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        startDate, endDate,
      });
    },
    "cash:list-movements": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat rincian pergerakan kas.");
      const value = inputObject(raw);
      const cashSessionId = requiredText(value.cashSessionId, "Sesi kas", 1, 80);
      return listLocalCashSessionMovements(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        branchId: session.branchId, cashSessionId,
      });
    },
    "cash:review-reconciliation": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mencatat pemeriksaan kas.");
      const value = inputObject(raw);
      const cashSessionId = requiredText(value.cashSessionId, "ID sesi kas", 1, 64);
      const note = requiredText(value.note, "Catatan pemeriksaan", 5, 1000);
      return reviewLocalCashReconciliation(requireDatabase(), {
        id: randomUUID(), tenantId: session.tenantId, userId: session.user.id,
        branchId: session.branchId, cashSessionId, reviewedAt: new Date().toISOString(), note,
      });
    },
    "cash:open-session": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka sesi kas.");
      const value = inputObject(raw);
      if (!Number.isSafeInteger(value.openingCash) || Number(value.openingCash) < 0 || Number(value.openingCash) > 1_000_000_000_000) {
        throw new Error("Modal awal harus berupa Rupiah bulat nonnegatif.");
      }
      const note = value.note == null ? null : requiredText(value.note, "Catatan", 0, 500);
      return openLocalCashSession(requireDatabase(), {
        id: randomUUID(), tenantId: session.tenantId, branchId: session.branchId,
        cashierId: session.user.id, openedAt: new Date().toISOString(),
        openingCash: Number(value.openingCash), note,
      });
    },
    "cash:record-movement": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mencatat pergerakan kas.");
      const value = inputObject(raw);
      const cashSessionId = requiredText(value.cashSessionId, "ID sesi kas", 1, 64);
      const type = value.type;
      if (type !== "cash_in" && type !== "cash_out" && type !== "expense") throw new Error("Jenis pergerakan kas tidak valid.");
      if (!Number.isSafeInteger(value.amount) || Number(value.amount) <= 0 || Number(value.amount) > 1_000_000_000_000) throw new Error("Nominal harus berupa Rupiah bulat positif.");
      const reason = requiredText(value.reason, "Keterangan", 1, 500);
      return recordLocalCashMovement(requireDatabase(), {
        id: randomUUID(), tenantId: session.tenantId, cashSessionId, type,
        amount: Number(value.amount), reason, createdBy: session.user.id, createdAt: new Date().toISOString(),
      });
    },
    "cash:close-session": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menutup sesi kas.");
      const value = inputObject(raw);
      const cashSessionId = requiredText(value.cashSessionId, "ID sesi kas", 1, 64);
      if (!Number.isSafeInteger(value.countedCash) || Number(value.countedCash) < 0 || Number(value.countedCash) > 1_000_000_000_000) {
        throw new Error("Uang fisik harus berupa Rupiah bulat nonnegatif.");
      }
      const note = value.note == null ? null : requiredText(value.note, "Catatan", 0, 500);
      return closeLocalCashSession(requireDatabase(), {
        tenantId: session.tenantId, cashSessionId, closedAt: new Date().toISOString(),
        closedBy: session.user.id, countedCash: Number(value.countedCash), note,
      });
    },
    "pos:get-catalog": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka kasir.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return getLocalPosCatalog(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, search,
      });
    },
    "pos:suspended-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat keranjang tersimpan.");
      return listLocalSuspendedCarts(requireDatabase(), {userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId});
    },
    "pos:active-cart": async raw => {
      const session=localSession;
      if(!session)throw Error("Silakan masuk.");
      const db=requireDatabase();
      const cash=await getLocalCashSession(db,{tenantId:session.tenantId,userId:session.user.id,branchId:session.branchId});
      if(raw.action==="read"){
        if(!cash)return null;
        const [row]=await db.query<{payload:string}>("SELECT payload FROM pos_active_carts WHERE cash_session_id=?",[cash.id]);
        return row?JSON.parse(row.payload):null;
      }
      if(raw.action!=="save" || !cash || cash.id!==raw.sessionId)throw Error("Sesi kas sudah berubah.");
      if(raw.cart===null){
        await db.query("DELETE FROM pos_active_carts WHERE cash_session_id=?",[cash.id]);
        return null;
      }
      const payload=JSON.stringify(raw.cart);
      if(payload.length>100000 || !Array.isArray(raw.cart.lines) || !raw.cart.lines.length || raw.cart.lines.length>100 ||
        raw.cart.lines.some(line=>typeof line.variantId!=="string" || !Number.isSafeInteger(line.quantityMilli) || line.quantityMilli<=0))
        throw Error("Keranjang tidak valid.");
      await db.query(`INSERT INTO pos_active_carts(cash_session_id,payload,updated_at) VALUES(?,?,?)
        ON CONFLICT(cash_session_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at`,
        [cash.id,payload,new Date().toISOString()]);
      return null;
    },
    "pos:suspended-save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan keranjang.");
      const value = inputObject(raw);
      if (!Array.isArray(value.lines)) throw new Error("Daftar item keranjang tidak valid.");
      const lines = value.lines.map((entry) => {
        const line = inputObject(entry);
        return {variantId:requiredText(line.variantId,"ID varian",1,64),quantityMilli:line.quantityMilli as number};
      });
      const db=requireDatabase();
      return db.transaction(async()=>{
      const saved=await saveLocalSuspendedCart(db, {
        userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,
        discount:raw.discount,discounts:raw.discounts,shippingFee:raw.shippingFee,
        label:requiredText(value.label,"Nama keranjang",1,100),lines,
        customerId:value.customerId==null||value.customerId===""?null:requiredText(value.customerId,"ID pelanggan",1,64),
        note:value.note==null?null:requiredText(value.note,"Catatan",0,500),
      });
      if(raw.activeSessionId){
        const cash=await getLocalCashSession(db,{tenantId:session.tenantId,userId:session.user.id,branchId:session.branchId});
        if(cash?.id!==raw.activeSessionId)throw Error("Sesi kas sudah berubah.");
        await db.query("DELETE FROM pos_active_carts WHERE cash_session_id=?",[cash.id]);
      }
      return saved;
      });
    },
    "pos:suspended-delete": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menghapus keranjang tersimpan.");
      const value = inputObject(raw);
      return deleteLocalSuspendedCart(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,cartId:requiredText(value.cartId,"ID keranjang",1,64)});
    },
    "pos:list-customers": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk memilih pelanggan.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return listLocalPosCustomers(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, search,
      });
    },
    "pos:get-tax-config": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka kasir.");
      return getLocalPosTaxConfig(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "pos:get-payment-methods": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka kasir.");
      return getLocalPosPaymentMethods(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "pos:list-printers": async () => {
      if (!localSession || !mainWindow) throw new Error("Silakan login untuk melihat printer.");
      const printers = await printerDeadline(mainWindow.webContents.getPrintersAsync(), 4000);
      return printers.map(printer => ({ name: printer.name, displayName: printer.displayName, isDefault: false }));
    },
    "pos:print-receipt": async (raw) => {
      if (!localSession || !mainWindow) throw new Error("Sesi aplikasi tidak tersedia untuk mencetak nota.");
      const value = inputObject(raw);
      const paperWidth = value.paperWidth === 58 ? 58 : value.paperWidth === 80 ? 80 : null;
      if (!paperWidth) throw new Error("Ukuran kertas nota harus 58 atau 80 mm.");
      const requestedName = typeof value.printerName === "string" ? value.printerName : "";
      if (requestedName && !(await printerDeadline(mainWindow.webContents.getPrintersAsync(), 4000)).some(printer => printer.name === requestedName)) throw new Error("Printer yang dipilih tidak ditemukan. Periksa koneksi printer.");
      const target = paperWidth === 58 ? 58000 : 80000;
      await printerDeadline(new Promise<void>((resolve, reject) => {
        mainWindow!.webContents.print({
          silent: true, printBackground: true, deviceName: requestedName || undefined,
          pageSize: { width: target, height: 2000000 }, margins: { marginType: "none" },
        }, (success, failureReason) => {
          if (success) resolve(); else reject(new Error(failureReason || "Printer tidak dapat menerima pekerjaan cetak."));
        });
      }));
      return { success: true as const };
    },
    "pos:checkout-intent-save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan pemulihan transaksi.");
      const value = inputObject(raw);
      const clientTxId = requiredText(value.clientTxId, "ID transaksi", 1, 64);
      const payload = inputObject(value.payload);
      if (payload.clientTxId !== clientTxId || !Array.isArray(payload.lines) || payload.lines.length < 1 || payload.lines.length > 100) {
        throw new Error("Data pemulihan transaksi tidak valid.");
      }
      await assertLocalAuthorization(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, permission: "pos.access", branchId: session.branchId,
      });
      const payloadJson = JSON.stringify(payload);
      if (payloadJson.length > 100_000) throw new Error("Data transaksi terlalu besar untuk disimpan.");
      const db = requireDatabase();
      const existing = await db.query<{branch_id:string;user_id:string;payload_json:string}>(
        "SELECT branch_id,user_id,payload_json FROM pos_checkout_intents WHERE tenant_id=? AND client_tx_id=? LIMIT 1;",
        [session.tenantId, clientTxId],
      );
      if (existing[0]) {
        if (existing[0].branch_id !== session.branchId || existing[0].user_id !== session.user.id) {
          throw new Error("ID transaksi pemulihan sudah digunakan oleh sesi kasir lain.");
        }
        if (existing[0].payload_json !== payloadJson) throw new Error("ID transaksi sudah terikat pada rincian checkout lain.");
        return { saved: true as const };
      }
      const now = new Date().toISOString();
      await db.exec(
        "INSERT INTO pos_checkout_intents (id,tenant_id,branch_id,user_id,client_tx_id,payload_json,created_at,updated_at) VALUES (" +
        [randomUUID(),session.tenantId,session.branchId,session.user.id,clientTxId,payloadJson,now,now].map(v => "'" + String(v).replaceAll("'","''") + "'").join(",") + ");"
      );
      return { saved: true as const };
    },
    "pos:checkout-intent-get": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk memulihkan transaksi.");
      await assertLocalAuthorization(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, permission: "pos.access", branchId: session.branchId,
      });
      const rows = await requireDatabase().query<{client_tx_id:string;payload_json:string}>(
        "SELECT client_tx_id,payload_json FROM pos_checkout_intents WHERE tenant_id=? AND branch_id=? AND user_id=? ORDER BY created_at LIMIT 1;",
        [session.tenantId,session.branchId,session.user.id],
      );
      if (!rows[0]) return null;
      const [receipt]=await requireDatabase().query<{id:string;invoice:string;total:number;change:number;due:number}>(
        "SELECT id,invoice_number AS invoice,grand_total AS total,change_amount AS change,due_amount AS due FROM sales WHERE tenant_id=? AND branch_id=? AND cashier_id=? AND client_tx_id=?",
        [session.tenantId,session.branchId,session.user.id,rows[0].client_tx_id]);
      return { receipt, clientTxId: rows[0].client_tx_id, payload: JSON.parse(rows[0].payload_json) };
    },
    "pos:checkout-intent-clear": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menghapus status pemulihan transaksi.");
      const value = inputObject(raw);
      const clientTxId = requiredText(value.clientTxId, "ID transaksi", 1, 64);
      await assertLocalAuthorization(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, permission: "pos.access", branchId: session.branchId,
      });
      await requireDatabase().exec(
        "DELETE FROM pos_checkout_intents WHERE tenant_id='" + session.tenantId.replaceAll("'","''") +
        "' AND branch_id='" + session.branchId.replaceAll("'","''") + "' AND user_id='" +
        session.user.id.replaceAll("'","''") + "' AND client_tx_id='" + clientTxId.replaceAll("'","''") + "';"
      );
      return { cleared: true as const };
    },
    "pos:checkout-intent-cancel": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membatalkan pemulihan transaksi.");
      const value = inputObject(raw);
      const clientTxId = requiredText(value.clientTxId, "ID transaksi", 1, 64);
      const db = requireDatabase();
      await assertLocalAuthorization(db, {
        userId: session.user.id, tenantId: session.tenantId, permission: "pos.access", branchId: session.branchId,
      });
      // Serialize the committed-sale check and intent deletion against checkout.
      // Without one write transaction, a concurrent checkout could commit between
      // the check and delete, erasing the only recovery record for that sale.
      await db.transaction(async () => {
        const committed = await db.query<{id:string}>(
          "SELECT id FROM sales WHERE tenant_id=? AND branch_id=? AND client_tx_id=? LIMIT 1;",
          [session.tenantId, session.branchId, clientTxId],
        );
        if (committed[0]) {
          throw new Error("Transaksi sudah tersimpan. Ulangi konfirmasi untuk memulihkan hasilnya; jangan batalkan.");
        }
        await db.exec(
          "DELETE FROM pos_checkout_intents WHERE tenant_id='" + session.tenantId.replaceAll("'","''") +
          "' AND branch_id='" + session.branchId.replaceAll("'","''") + "' AND user_id='" +
          session.user.id.replaceAll("'","''") + "' AND client_tx_id='" + clientTxId.replaceAll("'","''") + "';"
        );
      });
      return { cancelled: true as const };
    },
    "pos:checkout": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuat transaksi.");
      const value = inputObject(raw);
      if (!Array.isArray(value.lines)) throw new Error("Daftar item transaksi tidak valid.");
      const lines = value.lines.map((entry) => {
        const line = inputObject(entry);
        return {
          variantId: requiredText(line.variantId, "ID varian", 1, 64),
          quantityMilli: line.quantityMilli as number,
        };
      });
      const payments = value.payments === undefined ? undefined : (() => {
        if (!Array.isArray(value.payments)) throw new Error("Rincian pembayaran tidak valid.");
        return value.payments.map((entry) => {
          const payment = inputObject(entry);
          return {
            paymentMethodId: requiredText(payment.paymentMethodId, "Metode pembayaran", 1, 64),
            amount: payment.amount as number, tendered: payment.tendered as number,
            reference: payment.reference == null ? null : requiredText(payment.reference, "Referensi pembayaran", 0, 120),
          };
        });
      })();
      const paymentMethodId = value.paymentMethodId == null ? undefined : requiredText(value.paymentMethodId, "Metode pembayaran", 1, 64);
      if (!Number.isSafeInteger(value.tendered ?? 0) || Number(value.tendered ?? 0) < 0 || Number(value.tendered ?? 0) > 1_000_000_000_000) {
        throw new Error("Uang diterima tidak valid.");
      }
      const note = value.note == null ? null : requiredText(value.note, "Catatan", 0, 500);
      return checkoutLocalSale(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        sourceCartId:value.sourceCartId==null?undefined:requiredText(value.sourceCartId,"ID keranjang",1,64),
        lines, paymentMethodId, payments, cashSessionId: requiredText(value.cashSessionId, "ID sesi kas", 1, 64),
        tendered: Number(value.tendered ?? 0), note,
        discount:value.discount==null?"":requiredText(value.discount,"Diskon",0,20),
        discounts:value.discounts==null?{}:Object.fromEntries(Object.entries(inputObject(value.discounts)).map(([key,v])=>[key,requiredText(v,"Diskon barang",0,20)])),
        shippingFee:value.shippingFee==null?0:value.shippingFee as number,
        dueAmount: value.dueAmount === undefined ? 0 : value.dueAmount as number,
        dueDate: value.dueDate == null ? null : requiredText(value.dueDate,"Jatuh tempo",10,10),
        customerId: value.customerId == null || value.customerId === "" ? null : requiredText(value.customerId, "ID pelanggan", 1, 64),
        redeemPoints: value.redeemPoints === undefined ? 0 : Number(value.redeemPoints),
        clientTxId: value.clientTxId == null ? undefined : requiredText(value.clientTxId, "ID transaksi", 1, 64),
      });
    },
    "sales:list": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat riwayat penjualan.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return listLocalSales(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, search,
      });
    },
    "sales:void": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membatalkan penjualan.");
      const value = inputObject(raw);
      const db = requireDatabase();
      const cash = await db.query<{id:string}>(
        "SELECT id FROM cash_sessions WHERE tenant_id=? AND branch_id=? AND cashier_id=? AND closed_at IS NULL LIMIT 1;",
        [session.tenantId, session.branchId, session.user.id]);
      return voidLocalSale(db, {
        tenantId:session.tenantId, branchId:session.branchId, voidedBy:session.user.id,
        saleId:requiredText(value.saleId,"ID penjualan",1,64),
        reason:requiredText(value.reason,"Alasan pembatalan",3,500),
        voidedAt:new Date().toISOString(), cashSessionId:cash[0]?.id,
      });
    },
    "sales:return": async (raw) => {
      const session=localSession;if(!session)throw new Error("Silakan login untuk memproses retur.");
      const value=inputObject(raw);
      if(!Array.isArray(value.items))throw new Error("Daftar barang retur tidak valid.");
      return processLocalSaleReturn(requireDatabase(),{
        id:requiredText(value.id,"ID retur",1,64),tenantId:session.tenantId,userId:session.user.id,branchId:session.branchId,
        saleId:requiredText(value.saleId,"ID penjualan",1,64),
        refundMethodId:typeof value.refundMethodId==="string"?value.refundMethodId:null,
        reason:requiredText(value.reason,"Alasan retur",1,500),restock:value.restock!==false,
        createdAt:typeof value.createdAt==="string"?value.createdAt:new Date().toISOString(),
        items:value.items.map((rawItem)=>{const item=inputObject(rawItem);return {saleItemId:requiredText(item.saleItemId,"ID item",1,64),quantityMilli: (() => { if (!Number.isSafeInteger(item.quantityMilli) || Number(item.quantityMilli) <= 0) throw new Error("Jumlah retur harus berupa bilangan bulat positif."); return Number(item.quantityMilli); })()};}),
      });
    },
    "sales:get": async (raw) => {
      const session=localSession;
      if(!session) throw new Error("Silakan login untuk melihat detail penjualan.");
      const value=inputObject(raw);
      return getLocalSaleDetail(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,saleId:requiredText(value.saleId,"ID penjualan",1,64)});
    },
    "sales:print": async (raw) => {
      const session=localSession;
      if(!session) throw new Error("Silakan login untuk mencetak nota.");
      const value=inputObject(raw);
      const saleId=requiredText(value.saleId,"ID penjualan",1,64);
      const paperWidth=value.paperWidth===58?58:value.paperWidth===80?80:null;
      if(!paperWidth) throw new Error("Ukuran kertas harus 58 atau 80 mm.");
      const printerName=typeof value.printerName==="string"?value.printerName:"";
      const printers=mainWindow&&printerName?await printerDeadline(mainWindow.webContents.getPrintersAsync(), 4000):[];
      if(printerName&&!printers.some(p=>p.name===printerName)) throw new Error("Printer yang dipilih tidak ditemukan.");
      const sale=await getLocalSaleDetail(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,saleId});
      if(!sale) throw new Error("Transaksi tidak ditemukan pada cabang aktif.");
      const esc=(v:unknown)=>String(v??"").replace(/[&<>"]/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]??c));
      const money=(v:number)=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(v);
      const items=sale.items.map(i=>"<p>"+esc(i.productName)+" "+esc(i.variantName)+"<br>"+(i.quantityMilli/1000)+" x "+money(i.unitPrice)+" <b>"+money(i.lineTotal)+"</b></p>").join("");
      const pays=sale.payments.map(p=>"<p>"+esc(p.methodName)+" <span style='float:right'>"+money(p.amount)+"</span></p>").join("");
      const [receipt]=await requireDatabase().query<{store_name:string;receipt_header:string;receipt_footer:string}>("SELECT store_name,receipt_header,receipt_footer FROM store_settings WHERE tenant_id=?",[session.tenantId]);
      const html="<!doctype html><meta charset='utf-8'><style>@page{size:"+paperWidth+"mm auto;margin:3mm}body{font:12px Arial;width:"+(paperWidth-6)+"mm;margin:0}.center{text-align:center}.line{border-top:1px dashed;margin:7px 0}.row{display:flex;justify-content:space-between}</style><h3 class='center'>"+esc(receipt?.store_name)+"</h3><div class='center' style='white-space:pre-line'>"+esc(receipt?.receipt_header)+"</div><b>"+(sale.status==="voided"?"DIBATALKAN":"SALINAN NOTA")+"</b><p class='center'>"+esc(sale.branchName)+"</p><div class='line'></div><p>"+esc(sale.invoiceNumber)+"<br>"+esc(new Date(sale.createdAt).toLocaleString("id-ID"))+"<br>Kasir: "+esc(sale.cashierName)+"<br>Pelanggan: "+esc(sale.customerName||"Umum")+"</p><div class='line'></div>"+items+"<div class='line'></div><p>Subtotal: "+money(sale.subtotal)+"<br>Diskon: "+money(sale.itemDiscountTotal+sale.transactionDiscount)+"<br>Pajak: "+money(sale.taxAmount)+"<br>Biaya tambahan: "+money(sale.shippingFee)+"</p><h3>Total: "+money(sale.grandTotal)+"</h3><p>Dibayar: "+money(sale.paidAmount)+(sale.dueAmount>0?"<br>Sisa tagihan: "+money(sale.dueAmount):"")+"</p><div class='line'></div>"+pays+"<div class='line'></div><p class='center' style='white-space:pre-line'>"+esc(receipt?.receipt_footer)+"</p>";
      const printWindow=new BrowserWindow({show:false,width:480,height:800,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
      try {
        await printWindow.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent(html));
        await printerDeadline(new Promise<void>((resolve,reject)=>printWindow.webContents.print({silent:true,printBackground:true,deviceName:printerName||undefined,pageSize:{width:paperWidth===58?58000:80000,height:2000000},margins:{marginType:"none"}},(ok,reason)=>ok?resolve():reject(new Error(reason||"Printer gagal mencetak nota.")))));
      } finally { printWindow.destroy(); }
      return {success:true as const};
    },
    "customers:list": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat pelanggan.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return listLocalCustomers(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, search });
    },
    "customers:save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan pelanggan.");
      const value = inputObject(raw);
      const customer = inputObject(value.customer) as unknown as LocalCustomerInput;
      return saveLocalCustomer(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, customer });
    },
    "customers:sales-history": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk melihat riwayat pelanggan.");
      const value = inputObject(raw);
      return listLocalCustomerSaleHistory(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, customerId: requiredText(value.customerId, "ID pelanggan", 1, 64) });
    },
    "loyalty:memberships-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat tingkat member.");
      return listLocalMemberships(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId });
    },
    "loyalty:membership-save": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk mengelola tingkat member.");
      const value = inputObject(raw); const m = inputObject(value.membership);
      const int = (v: unknown, label: string, max: number) => { if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max) throw new Error(label + " tidak valid."); return v; };
      return saveLocalMembership(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, membership: {
        id: m.id == null ? null : requiredText(m.id, "ID tingkat member", 1, 64),
        name: requiredText(m.name, "Nama tingkat member", 1, 80),
        minTotalSpent: int(m.minTotalSpent, "Minimal belanja", 1000000000000),
        discountBp: int(m.discountBp, "Diskon", 10000),
        pointMultiplierBp: int(m.pointMultiplierBp, "Pengali poin", 100000),
        sortOrder: m.sortOrder === undefined ? 0 : int(m.sortOrder, "Urutan", 100000),
      }});
    },
    "loyalty:rules-get": async () => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk melihat aturan poin.");
      return getLocalLoyaltyRules(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId });
    },
    "loyalty:rules-save": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk mengatur loyalitas.");
      const value = inputObject(raw); const r = inputObject(value.rules);
      const int = (v: unknown, label: string, min: number, max: number) => { if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) throw new Error(label + " tidak valid."); return v; };
      if (typeof r.isActive !== "boolean") throw new Error("Status loyalitas tidak valid.");
      return saveLocalLoyaltyRules(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, rules: {
        isActive: r.isActive, spendPerPoint: int(r.spendPerPoint, "Belanja per poin", 1, 1000000000),
        pointValue: int(r.pointValue, "Nilai poin", 0, 1000000),
        minRedeemPoints: int(r.minRedeemPoints, "Minimal penukaran", 0, 1000000000),
        maxRedeemBp: int(r.maxRedeemBp, "Batas penukaran", 0, 10000),
        expiryDays: r.expiryDays === null ? null : int(r.expiryDays, "Masa berlaku poin", 1, 36500),
      }});
    },
    "loyalty:customer-history": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk melihat riwayat poin.");
      const value = inputObject(raw);
      return listLocalCustomerLoyaltyHistory(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, customerId: requiredText(value.customerId, "ID pelanggan", 1, 64) });
    },
    "loyalty:customer-redeem": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk mencatat penukaran poin.");
      const value = inputObject(raw);
      const points = value.points;
      if (typeof points !== "number" || !Number.isSafeInteger(points)) throw new Error("Jumlah poin tidak valid.");
      return redeemLocalCustomerPoints(requireDatabase(), { id: requiredText(value.id, "ID penukaran", 8, 64), userId: session.user.id, tenantId: session.tenantId, customerId: requiredText(value.customerId, "ID pelanggan", 1, 64), points, note: requiredText(value.note, "Catatan reward", 5, 500), createdAt: new Date().toISOString() });
    },

    "products:list": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka produk.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      const filter = value.status === undefined ? "all" : value.status;
      if (filter !== "all" && filter !== "active" && filter !== "inactive") throw new Error("Filter status produk tidak valid.");
      return listLocalProducts(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        search, status: filter,
      });
    },
    "products:get": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka produk.");
      const value = inputObject(raw);
      const productId = requiredText(value.productId, "ID produk", 1, 64);
      return getLocalProduct(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, productId,
      });
    },
    "products:get-options": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka produk.");
      return getLocalProductOptions(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "products:master": async raw=>{
      const s=localSession;
      if(!s)throw Error("Silakan login.");
      return saveMaster(requireDatabase(),{tenantId:s.tenantId,userId:s.user.id,branchId:s.branchId},raw);
    },
    "profile:get": async ()=>{
      const s=localSession;
      if(!s)throw Error("Silakan login.");
      const [profile]=await requireDatabase().query<{fullName:string;phone:string|null}>("SELECT full_name AS fullName,phone FROM profiles WHERE id=? AND status='active'",[s.user.id]);
      if(!profile)throw Error("Profil tidak ditemukan.");
      return profile;
    },
    "profile:save": async raw=>{
      const s=localSession;
      if(!s)throw Error("Silakan login.");
      const result=await saveProfile(requireDatabase(),s.user.id,raw);
      if(s===localSession)s.user.fullName=result.fullName;
      return result;
    },
    "products:save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan produk.");
      const value = inputObject(raw);
      const product = inputObject(value.product) as unknown as LocalProductInput;
      return saveLocalProduct(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, product,
      });
    },
    "products:export": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengekspor produk.");
      const db = requireDatabase();
      const products = await listLocalProducts(db, {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, status: "all",
      });
      if (!mainWindow) throw new Error("Jendela Bizni belum siap.");
      const date = new Date().toISOString().slice(0, 10);
      const picked = await dialog.showSaveDialog(mainWindow, {
        title: "Ekspor katalog produk Bizni",
        defaultPath: join(app.getPath("documents"), `Bizni-Produk-${date}.xlsx`),
        buttonLabel: "Simpan Excel",
        filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
      });
      if (picked.canceled || !picked.filePath) return { saved: false };
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Bizni";
      workbook.created = new Date();
      const sheet = workbook.addWorksheet("Produk");
      sheet.columns = [
        { header: "Nama Produk", key: "productName", width: 30 },
        { header: "Kategori", key: "category", width: 20 },
        { header: "SKU", key: "sku", width: 20 },
        { header: "Nama Varian", key: "variant", width: 22 },
        { header: "Barcode", key: "barcode", width: 20 },
        { header: "Harga Modal", key: "costPrice", width: 16 },
        { header: "Harga Jual", key: "sellPrice", width: 16 },
        { header: "Harga Member", key: "memberPrice", width: 16 },
        { header: "Harga Grosir", key: "wholesalePrice", width: 16 },
        { header: "Minimal Grosir", key: "wholesaleMinQty", width: 16 },
        { header: "Stok", key: "stock", width: 14 },
        { header: "Batas Stok Minimum", key: "minStock", width: 18 },
        { header: "Status Produk", key: "productStatus", width: 16 },
        { header: "Status Varian", key: "variantStatus", width: 16 },
      ];
      for (const product of products) {
        for (const variant of product.variants) {
          sheet.addRow({
            productName: product.name,
            category: product.categoryName ?? "",
            sku: variant.sku,
            variant: variant.name,
            barcode: variant.barcode ?? "",
            costPrice: variant.costPrice,
            sellPrice: variant.sellPrice,
            memberPrice: variant.memberPrice ?? "",
            wholesalePrice: variant.wholesalePrice ?? "",
            wholesaleMinQty: variant.wholesaleMinQtyMilli == null ? "" : variant.wholesaleMinQtyMilli / 1000,
            stock: variant.stockMilli / 1000,
            minStock: variant.minStockMilli / 1000,
            productStatus: product.status,
            variantStatus: variant.status,
          });
        }
      }
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = { from: "A1", to: "N1" };
      sheet.getRow(1).font = { bold: true };
      await workbook.xlsx.writeFile(picked.filePath);
      return { saved: true };
    },
    "products:import-preview": async () => {
      if (!localSession) throw new Error("Silakan login untuk mengimpor produk.");
      await assertLocalAuthorization(requireDatabase(), { userId: localSession.user.id, tenantId: localSession.tenantId, permission: "products.manage", branchId: localSession.branchId });
      return chooseProductImportPreview();
    },
    "products:import-remap": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk memetakan kolom impor.");
      const source = lastProductImportSource;
      if (!source) throw new Error("Pilih file impor terlebih dahulu.");
      const value = inputObject(raw);
      const rawMapping = inputObject(value.mapping);
      const mapping: ProductImportMapping = {};
      for (const [field, header] of Object.entries(rawMapping)) {
        if (header !== null && header !== "" && (typeof header !== "string" || !source.headers.includes(header))) throw new Error("Pemetaan kolom mengandung judul yang tidak ditemukan di file.");
        (mapping as Record<string, string | null>)[field] = typeof header === "string" ? header : null;
      }
      await assertLocalAuthorization(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, permission: "products.manage", branchId: session.branchId });
      return previewProductImport(source.headers, source.rows, mapping);
    },
    "products:import": async (raw) => {
      const session = localSession; if (!session) throw new Error("Silakan login untuk mengimpor produk.");
      const value = inputObject(raw); const rawRecords: unknown = value.records; if (!Array.isArray(rawRecords) || rawRecords.length > 20000) throw new Error("Daftar impor tidak valid atau melebihi 20.000 baris."); const records: unknown[] = rawRecords;
      const db = requireDatabase(); await assertLocalAuthorization(db, { userId: session.user.id, tenantId: session.tenantId, permission: "products.manage", branchId: session.branchId });
      return db.transaction(async () => {
        let imported = 0, skipped = 0; const failed: Array<{ row: number; name: string; reason: string }> = [];
        for (const rawRecord of records) {
        try {
          const record = inputObject(rawRecord) as unknown as ProductImportRecord;
          if (typeof record.name !== "string" || !record.name.trim() || !Number.isSafeInteger(record.sellPrice) || record.sellPrice < 0 || !Number.isSafeInteger(record.costPrice) || record.costPrice < 0) throw new Error("Data produk tidak valid.");
          if (Array.isArray(record.errors) && record.errors.length) { skipped += 1; continue; }
          const sku = (typeof record.sku === "string" ? record.sku.trim() : "") || ("IMP-" + randomUUID().slice(0, 12).toUpperCase());
          const primaryBarcode = typeof record.barcode === "string" ? record.barcode.trim() : "";
          const alternateBarcode = typeof record.alternateBarcode === "string" ? record.alternateBarcode.trim() : "";
          const existing = await db.query<{ id: string }>(
            "SELECT p.id FROM products p JOIN product_variants pv ON pv.tenant_id = p.tenant_id AND pv.product_id = p.id LEFT JOIN product_barcodes pb ON pb.tenant_id = pv.tenant_id AND pb.variant_id = pv.id WHERE p.tenant_id = ? AND p.deleted_at IS NULL AND pv.deleted_at IS NULL AND (lower(pv.sku) = lower(?) OR (? <> '' AND pb.barcode = ?) OR (? <> '' AND pb.barcode = ?)) LIMIT 1;",
            [session.tenantId, sku, primaryBarcode, primaryBarcode, alternateBarcode, alternateBarcode]);
          if (existing[0]) { skipped += 1; continue; }
          let categoryId: string | null = null;
          if (typeof record.category === "string" && record.category.trim()) {
            const categoryName = record.category.trim().slice(0, 80);
            const found = await db.query<{ id: string }>("SELECT id FROM categories WHERE tenant_id = ? AND lower(name) = lower(?) AND deleted_at IS NULL LIMIT 1;", [session.tenantId, categoryName]);
            categoryId = found[0]?.id ?? randomUUID();
            if (!found[0]) await db.query("INSERT INTO categories (id, tenant_id, parent_id, name, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?) RETURNING id;", [categoryId, session.tenantId, categoryName, new Date().toISOString(), new Date().toISOString()]);
          }
          let unitId: string | null = null;
          if (typeof record.unit === "string" && record.unit.trim()) {
            const unitName = record.unit.trim().slice(0, 30);
            const found = await db.query<{ id: string }>("SELECT id FROM units WHERE tenant_id = ? AND lower(name) = lower(?) LIMIT 1;", [session.tenantId, unitName]);
            unitId = found[0]?.id ?? randomUUID();
            if (!found[0]) await db.query("INSERT INTO units (id, tenant_id, name, allow_decimal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;", [unitId, session.tenantId, unitName, Number.isSafeInteger(record.stockMilli) && Number(record.stockMilli) % 1000 !== 0 ? 1 : 0, new Date().toISOString(), new Date().toISOString()]);
          }
          await saveLocalProduct(db, { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, product: {
            name: record.name.trim().slice(0, 160), categoryId, unitId, trackStock: true, variants: [{ sku, name: typeof record.variantName === "string" ? record.variantName.slice(0, 120) : "",
              costPrice: record.costPrice, sellPrice: record.sellPrice, barcode: typeof record.barcode === "string" ? record.barcode.trim() || null : null,
              alternateBarcodes: typeof record.alternateBarcode === "string" && record.alternateBarcode.trim() ? [record.alternateBarcode.trim()] : [],
              barcodeFormat: (() => {
                const code = primaryBarcode;
                const validCheckDigit = (digits: string, firstWeight: 1 | 3): boolean => {
                  const values = [...digits].map(Number);
                  const check = values.pop();
                  if (check === undefined || values.some(value => !Number.isInteger(value))) return false;
                  const sum = values.reduce((total, value, index) => total + value * (index % 2 === 0 ? firstWeight : firstWeight === 1 ? 3 : 1), 0);
                  return (10 - (sum % 10)) % 10 === check;
                };
                if (/^\d{13}$/.test(code) && validCheckDigit(code, 1)) return "EAN13" as const;
                if (/^\d{8}$/.test(code) && validCheckDigit(code, 3)) return "EAN8" as const;
                if (/^\d{12}$/.test(code) && validCheckDigit(code, 3)) return "UPC" as const;
                return "CODE128" as const;
              })(), initialStockMilli: Number.isSafeInteger(record.stockMilli) && Number(record.stockMilli) > 0 ? Number(record.stockMilli) : null }],
          }});
          imported += 1;
          } catch (error) {
            const record = rawRecord && typeof rawRecord === "object" ? rawRecord as Record<string, unknown> : {};
            const row = Number.isSafeInteger(record.sourceRow) ? Number(record.sourceRow) : 0;
            const name = typeof record.name === "string" ? record.name.slice(0, 160) : "Baris tidak dikenal";
            throw new Error("Impor dibatalkan pada baris " + row + " (" + name + "). Seluruh perubahan dalam file ini sudah dibatalkan. " + (error instanceof Error ? error.message : "Gagal mengimpor produk."));
          }
        }
        return { imported, skipped, failed };
      });
    },

    "products:archive": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengarsipkan produk.");
      const value = inputObject(raw);
      const productId = requiredText(value.productId, "ID produk", 1, 64);
      await archiveLocalProduct(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, productId,
      });
      return { success: true as const };
    },
    "inventory:list": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka persediaan.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return listLocalInventory(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        branchId: session.branchId, search,
      });
    },
    "inventory:warehouses-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat daftar gudang.");
      return listLocalWarehouses(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId });
    },
    "inventory:warehouse-inventory": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat stok gudang.");
      const value = inputObject(raw);
      const search = value.search === undefined ? "" : requiredText(value.search, "Pencarian", 0, 100);
      return listLocalWarehouseInventory(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        warehouseId: requiredText(value.warehouseId, "ID gudang", 1, 64), search,
      });
    },
    "inventory:warehouse-create": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuat gudang.");
      const value = inputObject(raw);
      return createLocalWarehouse(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        code: requiredText(value.code, "Kode gudang", 1, 16), name: requiredText(value.name, "Nama gudang", 2, 100),
      });
    },
    "inventory:transfers-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat transfer stok.");
      return listLocalStockTransfers(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId });
    },
    "inventory:transfer-create": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuat transfer stok.");
      const value = inputObject(raw);
      if (!Array.isArray(value.items)) throw new Error("Daftar item transfer tidak valid.");
      return createLocalStockTransfer(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        clientTxId: requiredText(value.clientTxId, "ID transaksi", 1, 64),
        sourceWarehouseId: requiredText(value.sourceWarehouseId, "Gudang asal", 1, 64),
        destinationWarehouseId: requiredText(value.destinationWarehouseId, "Gudang tujuan", 1, 64),
        note: value.note == null ? null : requiredText(value.note, "Catatan", 0, 500),
        items: value.items.map(entry => {
          const item = inputObject(entry);
          if (!Number.isSafeInteger(item.quantityMilli)) throw new Error("Kuantitas transfer harus bilangan milli-unit bulat.");
          return { variantId: requiredText(item.variantId, "ID varian", 1, 64), quantityMilli: Number(item.quantityMilli) };
        }),
      });
    },
    "inventory:transfer-get": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka transfer stok.");
      const value = inputObject(raw);
      return getLocalStockTransfer(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, transferId: requiredText(value.transferId, "ID transfer", 1, 64) });
    },
    "inventory:transfer-dispatch": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengirim transfer stok.");
      const value = inputObject(raw);
      return dispatchLocalStockTransfer(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, transferId: requiredText(value.transferId, "ID transfer", 1, 64) });
    },
    "inventory:transfer-receive": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menerima transfer stok.");
      const value = inputObject(raw);
      if (!Array.isArray(value.items)) throw new Error("Daftar item penerimaan tidak valid.");
      return receiveLocalStockTransfer(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        transferId: requiredText(value.transferId, "ID transfer", 1, 64),
        clientTxId: requiredText(value.clientTxId, "ID transaksi", 1, 64),
        items: value.items.map(entry => {
          const item = inputObject(entry);
          if (!Number.isSafeInteger(item.quantityMilli)) throw new Error("Jumlah diterima harus bilangan milli-unit bulat.");
          return { transferItemId: requiredText(item.transferItemId, "ID item transfer", 1, 64), quantityMilli: Number(item.quantityMilli) };
        }),
      });
    },
    "inventory:transfer-cancel": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membatalkan transfer stok.");
      const value = inputObject(raw);
      return cancelLocalStockTransfer(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId, transferId: requiredText(value.transferId, "ID transfer", 1, 64) });
    },
    "inventory:movements": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat riwayat stok.");
      return listLocalInventoryMovements(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "inventory:adjust": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyesuaikan stok.");
      const value = inputObject(raw);
      if (!Number.isSafeInteger(value.deltaMilli) || !Number.isSafeInteger(value.unitCost)) {
        throw new Error("Jumlah perubahan dan harga modal harus berupa angka bulat.");
      }
      return adjustLocalStock(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        variantId: requiredText(value.variantId, "ID varian", 1, 64),
        deltaMilli: Number(value.deltaMilli), unitCost: Number(value.unitCost),
        reason: requiredText(value.reason, "Alasan", 3, 500),
        clientTxId: requiredText(value.clientTxId, "ID transaksi", 1, 64),
      });
    },
    "inventory:stocktake-list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat riwayat stok opname.");
      return listLocalStocktakes(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "inventory:stocktake-cancel": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membatalkan stok opname.");
      const value = inputObject(raw);
      return cancelLocalStocktake(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        stocktakeId: requiredText(value.stocktakeId, "ID opname", 1, 64),
      });
    },
    "inventory:stocktake-create": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk memulai stok opname.");
      const value = raw === undefined ? {} : inputObject(raw);
      return createLocalStocktake(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        note: value.note == null ? null : requiredText(value.note, "Catatan", 0, 500),
      });
    },
    "inventory:stocktake-get": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka stok opname.");
      const value = inputObject(raw);
      return getLocalStocktake(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        stocktakeId: requiredText(value.stocktakeId, "ID opname", 1, 64),
      });
    },
    "inventory:stocktake-save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan hasil opname.");
      const value = inputObject(raw);
      if (!Array.isArray(value.counts)) throw new Error("Daftar hitung fisik tidak valid.");
      return saveLocalStocktakeCounts(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        stocktakeId: requiredText(value.stocktakeId, "ID opname", 1, 64),
        counts: value.counts as Array<{ itemId: string; countedQuantityMilli: number }>,
      });
    },
    "inventory:stocktake-finalize": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyelesaikan stok opname.");
      const value = inputObject(raw);
      return finalizeLocalStocktake(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
        stocktakeId: requiredText(value.stocktakeId, "ID opname", 1, 64),
      });
    },
    "suppliers:list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat supplier.");
      return listLocalSuppliers(requireDatabase(), { userId: session.user.id, tenantId: session.tenantId });
    },
    "suppliers:save": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menyimpan supplier.");
      const value = inputObject(raw);
      const id = value.id == null ? randomUUID() : requiredText(value.id, "ID supplier", 1, 64);
      const optional = (key: string, label: string, max: number) =>
        value[key] == null || value[key] === "" ? null : requiredText(value[key], label, 0, max);
      return saveLocalSupplier(requireDatabase(), {
        id, tenantId: session.tenantId, userId: session.user.id,
        name: requiredText(value.name, "Nama supplier", 1, 120),
        contactName: optional("contactName", "Nama kontak", 120),
        phone: optional("phone", "Nomor telepon", 40),
        email: optional("email", "Email", 160),
        address: optional("address", "Alamat", 500),
        paymentTermDays: value.paymentTermDays as number,
        note: optional("note", "Catatan", 500),
        updatedAt: new Date().toISOString(),
      });
    },
    "suppliers:archive": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mengarsipkan supplier.");
      const value = inputObject(raw);
      await archiveLocalSupplier(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        supplierId: requiredText(value.supplierId, "ID supplier", 1, 64),
        archivedAt: new Date().toISOString(),
      });
      return { success: true as const };
    },
    "purchases:list": async () => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk melihat pembelian.");
      return listLocalPurchases(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId, branchId: session.branchId,
      });
    },
    "purchases:get": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuka pembelian.");
      const value = inputObject(raw);
      return getLocalPurchase(requireDatabase(), {
        userId: session.user.id, tenantId: session.tenantId,
        branchId: session.branchId, purchaseId: requiredText(value.purchaseId, "ID pembelian", 1, 64),
      });
    },
    "purchases:create": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk membuat pembelian.");
      const value = inputObject(raw);
      if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100) {
        throw new Error("Pembelian harus memiliki 1–100 item.");
      }
      const db = requireDatabase();
      const warehouses = await db.query<{ id: string }>(
        "SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? AND is_default = 1 AND status = 'active' LIMIT 1;",
        [session.tenantId, session.branchId],
      );
      if (!warehouses[0]) throw new Error("Gudang utama cabang tidak ditemukan.");
      const items = value.items.map((entry) => {
        const item = inputObject(entry);
        if (!Number.isSafeInteger(item.quantityMilli) || Number(item.quantityMilli) <= 0 ||
            !Number.isSafeInteger(item.unitCost) || Number(item.unitCost) < 0) {
          throw new Error("Kuantitas dan harga modal item pembelian tidak valid.");
        }
        return {
          id: randomUUID(),
          variantId: requiredText(item.variantId, "ID varian", 1, 64),
          quantityMilli: Number(item.quantityMilli),
          unitCost: Number(item.unitCost),
          discountAmount: 0,
          lineTotal: Number((BigInt(Number(item.unitCost)) * BigInt(Number(item.quantityMilli)) + 500n) / 1000n),
        };
      });
      const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
      const discountAmount = value.discountAmount ?? 0;
      const additionalCost = value.additionalCost ?? 0;
      const taxAmount = value.taxAmount ?? 0;
      for (const [label, amount] of [["Diskon", discountAmount], ["Biaya tambahan", additionalCost], ["Pajak", taxAmount]] as const) {
        if (!Number.isSafeInteger(amount) || Number(amount) < 0 || Number(amount) > 1_000_000_000_000) {
          throw new Error(label + " harus berupa Rupiah bulat nonnegatif.");
        }
      }
      const grandTotal = subtotal - Number(discountAmount) + Number(additionalCost) + Number(taxAmount);
      if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(grandTotal) || grandTotal < 0) {
        throw new Error("Total pembelian melebihi batas yang didukung.");
      }
      const now = new Date();
      const timestamp = now.toISOString();
      const poNumber = "PO-" + timestamp.replace(/[-:TZ.]/g, "").slice(0, 14) + "-" + randomUUID().slice(0, 4).toUpperCase();
      return createLocalPurchaseOrder(db, {
        id: randomUUID(), tenantId: session.tenantId,
        supplierId: requiredText(value.supplierId, "Supplier", 1, 64),
        branchId: session.branchId, warehouseId: warehouses[0].id,
        clientTxId: requiredText(value.clientTxId,"ID transaksi",1,64), poNumber, orderDate: new Date(Date.parse(timestamp)+7*3600000).toISOString().slice(0,10),
        dueDate: value.dueDate == null || value.dueDate === "" ? null : requiredText(value.dueDate, "Tanggal jatuh tempo", 10, 10),
        createdAt: timestamp, createdBy: session.user.id,
        note: value.note == null ? null : requiredText(value.note, "Catatan", 0, 500),
        subtotal, discountAmount: Number(discountAmount),
        additionalCost: Number(additionalCost), taxAmount: Number(taxAmount),
        grandTotal, items, receiveImmediately: value.receiveImmediately === true,
      });
    },
    "purchases:pay": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mencatat pembayaran supplier.");
      const value = inputObject(raw);
      if (!Number.isSafeInteger(value.amount) || Number(value.amount) <= 0 || Number(value.amount) > 1_000_000_000_000) {
        throw new Error("Nominal pembayaran harus berupa Rupiah bulat positif.");
      }
      const reference = value.reference == null || value.reference === ""
        ? null : requiredText(value.reference, "Referensi pembayaran", 1, 120);
      const paidAt = value.paidAt == null || value.paidAt === ""
        ? new Date().toISOString() : requiredText(value.paidAt, "Tanggal pembayaran", 10, 40);
      if(!Number.isFinite(Date.parse(paidAt)))throw new Error("Tanggal pembayaran tidak valid.");
      return payLocalSupplier(requireDatabase(), {
        id: randomUUID(), tenantId: session.tenantId, branchId:session.branchId,
        cashSessionId:value.cashSessionId==null?null:requiredText(value.cashSessionId,"Sesi kas",1,64),
        purchaseId: requiredText(value.purchaseId, "ID pembelian", 1, 64),
        paymentMethodId: requiredText(value.paymentMethodId, "Metode pembayaran", 1, 64),
        clientTxId: requiredText(value.clientTxId,"ID transaksi",1,64), amount: Number(value.amount), paidAt:new Date(paidAt).toISOString(),
        reference, createdBy: session.user.id,
      });
    },
    "purchases:return": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk mencatat retur pembelian.");
      const value = inputObject(raw);
      if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100) {
        throw new Error("Retur harus memiliki 1–100 item.");
      }
      const purchaseId = requiredText(value.purchaseId, "ID pembelian", 1, 64);
      const reason = requiredText(value.reason, "Alasan retur", 3, 500);
      const db = requireDatabase();
      const purchase = await getLocalPurchase(db, {
        userId: session.user.id, tenantId: session.tenantId,
        branchId: session.branchId, purchaseId,
      });
      if (!purchase) throw new Error("Pembelian tidak ditemukan.");
      const items = value.items.map((entry) => {
        const item = inputObject(entry);
        const purchaseItemId = requiredText(item.purchaseItemId, "Item pembelian", 1, 64);
        const source = purchase.items.find(candidate => candidate.id === purchaseItemId);
        if (!source) throw new Error("Item retur tidak berasal dari pesanan ini.");
        if (!Number.isSafeInteger(item.quantityMilli) || Number(item.quantityMilli) <= 0) {
          throw new Error("Kuantitas retur harus berupa bilangan positif.");
        }
        const quantityMilli = Number(item.quantityMilli);
        const amountBig = (BigInt(source.lineTotal) * BigInt(quantityMilli) + BigInt(source.quantityMilli) / 2n) / BigInt(source.quantityMilli);
        if (amountBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Nilai retur melebihi batas yang didukung.");
        return {
          id: randomUUID(), purchaseItemId, variantId: source.variantId,
          quantityMilli, amount: Number(amountBig),
        };
      });
      const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
      if (!Number.isSafeInteger(totalAmount)) throw new Error("Total retur melebihi batas yang didukung.");
      const now = new Date().toISOString();
      const returnNumber = "RTB-" + now.replace(/[-:TZ.]/g, "").slice(0, 14) + "-" + randomUUID().slice(0, 4).toUpperCase();
      return returnLocalPurchase(db, {
        id: randomUUID(), tenantId: session.tenantId, purchaseId,
        clientTxId: requiredText(value.clientTxId,"ID transaksi",1,64), returnNumber, warehouseId: purchase.warehouseId,
        totalAmount, reason, createdBy: session.user.id, createdAt: now, items,
      });
    },
    "purchases:receive": async (raw) => {
      const session = localSession;
      if (!session) throw new Error("Silakan login untuk menerima barang.");
      const value = inputObject(raw);
      if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100) {
        throw new Error("Penerimaan harus memiliki 1–100 item.");
      }
      const purchaseId = requiredText(value.purchaseId, "ID pembelian", 1, 64);
      const items = value.items.map((entry) => {
        const item = inputObject(entry);
        if (!Number.isSafeInteger(item.quantityMilli) || Number(item.quantityMilli) <= 0 ||
            !Number.isSafeInteger(item.unitCost) || Number(item.unitCost) < 0) {
          throw new Error("Kuantitas penerimaan dan harga modal tidak valid.");
        }
        return {
          id: randomUUID(),
          purchaseItemId: requiredText(item.purchaseItemId, "ID item pembelian", 1, 64),
          quantityMilli: Number(item.quantityMilli), unitCost: Number(item.unitCost),
        };
      });
      return receiveLocalPurchase(requireDatabase(), {
        id: randomUUID(), tenantId: session.tenantId, purchaseId,
        clientTxId: requiredText(value.clientTxId,"ID transaksi",1,64), receivedAt: new Date().toISOString(),
        receivedBy: session.user.id,
        note: value.note == null ? null : requiredText(value.note, "Catatan", 0, 500),
        items,
      });
    },
    "receivables:list": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk melihat piutang.");
      const value=inputObject(raw);
      const status=value.status==="open"||value.status==="partial"||value.status==="paid"?value.status:"all";
      return listLocalReceivables(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,
        search:value.search==null?"":requiredText(value.search,"Pencarian",0,100),status,
      });
    },
    "receivables:get": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk melihat detail piutang.");
      const value=inputObject(raw);
      return getLocalReceivableDetail(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,
        receivableId:requiredText(value.receivableId,"ID piutang",1,64),
      });
    },
    "receivables:payment-methods": async () => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk melihat metode pembayaran.");
      return listLocalReceivablePaymentMethods(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,
      });
    },
    "receivables:collect": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk menerima pembayaran piutang.");
      const value=inputObject(raw),amount=Number(value.amount);
      if(!Number.isSafeInteger(amount)||amount<=0)throw new Error("Nominal pembayaran harus berupa bilangan Rupiah positif.");
      const db=requireDatabase();
      const sessions=await db.query<{id:string}>(
        "SELECT id FROM cash_sessions WHERE tenant_id=? AND branch_id=? AND cashier_id=? AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1;",
        [session.tenantId,session.branchId,session.user.id],
      );
      return collectLocalReceivable(db,{
        id:randomUUID(),tenantId:session.tenantId,receivableId:requiredText(value.receivableId,"ID piutang",1,64),
        paymentMethodId:requiredText(value.paymentMethodId,"Metode pembayaran",1,64),
        clientTxId:requiredText(value.clientTxId,"ID transaksi",1,80),amount,
        reference:value.reference==null?null:requiredText(value.reference,"Referensi",0,120),
        paidAt:new Date().toISOString(),createdBy:session.user.id,cashSessionId:sessions[0]?.id??null,
      });
    },
    "reports:get": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk membuka laporan.");
      const value=inputObject(raw);
      return getLocalReportData(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,branchId:value.branchId==null?session.branchId:requiredText(value.branchId,"Cabang",1,64),
        startDate:requiredText(value.startDate,"Tanggal awal",10,10),
        endDate:requiredText(value.endDate,"Tanggal akhir",10,10),
      });
    },
    "team:roles-list": async () => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk mengelola peran.");
      return listLocalTeamRoles(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId});
    },
    "team:staff-list": async () => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk mengelola staf.");
      return listLocalTeamStaff(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId});
    },
    "branches:details":async()=>{
      const s=localSession;if(!s)throw Error("Silakan login.");
      const db=requireDatabase();
      await assertLocalAuthorization(db,{userId:s.user.id,tenantId:s.tenantId,branchId:s.branchId,permission:"branches.manage"});
      const [row]=await db.query<{code:string;name:string;phone:string;address:string}>("SELECT code,name,COALESCE(phone,'') AS phone,COALESCE(address,'') AS address FROM branches WHERE tenant_id=? AND id=?",[s.tenantId,s.branchId]);
      if(!row)throw Error("Cabang tidak ditemukan.");
      return row;
    },
    "branches:update":async raw=>{
      const s=localSession;if(!s)throw Error("Silakan login.");
      const saved=await updateBranch(requireDatabase(),{userId:s.user.id,tenantId:s.tenantId,branchId:s.branchId},raw);
      if(s===localSession)s.branchName=saved.name;
      return saved;
    },
    "branches:list": async () => {
      const session=localSession;
      if (!session) throw new Error("Silakan login.");
      return accessibleBranches(requireDatabase(),session.user.id,session.tenantId);
    },
    "branches:create": async raw => {
      const session=localSession;
      if (!session) throw new Error("Silakan login.");
      const value=inputObject(raw);
      return createLocalBranch(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,branchId:session.branchId,
        code:requiredText(value.code,"Kode",1,12),name:requiredText(value.name,"Nama",2,120),
        address:value.address==null?"":requiredText(value.address,"Alamat",0,300),phone:value.phone==null?"":requiredText(value.phone,"Telepon",0,30)
      });
    },
    "branches:switch": async raw => {
      const session=localSession;
      if (!session) throw new Error("Silakan login.");
      const id=requiredText(inputObject(raw).id,"ID cabang",1,64);
      const db=requireDatabase();
      const branches=await accessibleBranches(db,session.user.id,session.tenantId);
      const branch=branches.find(b=>b.id===id);
      if (!branch) throw new Error("Cabang tidak aktif atau tidak dapat diakses.");
      if (id!==session.branchId && (await db.query(
        "SELECT 1 FROM pos_checkout_intents WHERE tenant_id=? AND branch_id=? AND user_id=? LIMIT 1",
        [session.tenantId,session.branchId,session.user.id])).length)
        throw new Error("Selesaikan pemulihan transaksi kasir sebelum pindah cabang.");
      if (session!==localSession) throw new Error("Sesi berubah. Silakan masuk kembali.");
      stopLinks();localSession={...session,branchId:id,branchName:branch.name};
      return sessionOutput();
    },
    "team:branches-list": async () => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk mengelola staf.");
      return listLocalTeamBranches(requireDatabase(),{userId:session.user.id,tenantId:session.tenantId});
    },
    "team:role-save": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk mengelola peran.");
      const value=inputObject(raw);
      if(!Array.isArray(value.permissions))throw new Error("Daftar hak akses tidak valid.");
      return saveLocalTeamRole(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,
        id:value.id==null?null:requiredText(value.id,"ID peran",1,64),
        name:requiredText(value.name,"Nama peran",2,80),
        description:value.description==null?null:requiredText(value.description,"Deskripsi",0,240),
        permissions:value.permissions.map(entry=>requiredText(entry,"Kode hak akses",3,80)) as import("../../../../packages/domain/src/permissions").Permission[],
      });
    },
    "team:staff-save": async (raw) => {
      const session=localSession;
      if(!session)throw new Error("Silakan login untuk mengelola staf.");
      const value=inputObject(raw);
      if(!Array.isArray(value.branchIds))throw new Error("Daftar cabang tidak valid.");
      const password=value.password==null||value.password===""?null:requiredText(value.password,"Kata sandi",8,256);
      return saveLocalTeamStaff(requireDatabase(),{
        userId:session.user.id,tenantId:session.tenantId,
        id:value.id==null?null:requiredText(value.id,"ID staf",1,64),
        username:requiredText(value.username,"Username",3,60),
        fullName:requiredText(value.fullName,"Nama staf",2,120),
        phone:value.phone==null?null:requiredText(value.phone,"Nomor telepon",6,20),
        passwordHash:password?await hashLocalPassword(password):null,
        roleId:requiredText(value.roleId,"Peran",1,64),
        branchIds:value.branchIds.map(entry=>requiredText(entry,"ID cabang",1,64)),
        allBranches:value.allBranches===true,
        status:value.status==="disabled"?"disabled":"active",
      });
    },
    "setup:create": async (raw) => {
      await ensureLicensed();
      const value = inputObject(raw);
      const businessName = requiredText(value.businessName, "Nama usaha", 2, 120);
      const ownerName = requiredText(value.ownerName, "Nama pemilik", 2, 120);
      const username = requiredText(value.username, "Username", 3, 60).toLowerCase();
      const password = requiredText(value.password, "Kata sandi", 8, 256);
      const pin = requiredText(value.pin, "PIN pemulihan", 6, 6);
      if (!/^\d{6}$/.test(pin)) throw new Error("PIN pemulihan harus tepat 6 digit.");
      const branchName = requiredText(value.branchName, "Nama cabang", 2, 120);
      const now = new Date().toISOString();
      const tenantId = randomUUID();
      const profileId = randomUUID();
      const branchId = randomUUID();
      const secret = randomBytes(32).toString("hex");
      await saveRecoveryFile(username, profileId, secret);
      await setupLocalBusiness(requireDatabase(), {
        tenantId, tenantName: businessName, businessType: "retail",
        profileId, username, fullName: ownerName, passwordHash: await hashLocalPassword(password),
        pinHash: await hashLocalPin(pin), recoverySecretHash: recoverySecretHash(secret),
        roleId: randomUUID(), tenantUserId: randomUUID(),
        branchId, branchCode: "PUSAT", branchName,
        warehouseId: randomUUID(), warehouseCode: "UTAMA", warehouseName: "Gudang Utama",
        storeName: businessName, paymentMethodIds: { cash: randomUUID(), transfer: randomUUID(), qris: randomUUID() },
        createdAt: now,
      });
      stopLinks(); localSession = null;
      return { success: true as const };
    },
    "auth:recover": async (raw) => {
      const value = inputObject(raw);
      const username = requiredText(value.username, "Username", 3, 60).toLowerCase();
      const pin = requiredText(value.pin, "PIN pemulihan", 6, 6);
      const newPassword = requiredText(value.newPassword, "Kata sandi baru", 8, 256);
      const newPin = requiredText(value.newPin, "PIN baru", 6, 6);
      if (!/^\d{6}$/.test(pin) || !/^\d{6}$/.test(newPin)) throw new Error("PIN harus tepat 6 digit.");
      const db = requireDatabase();
      const record = await getLocalRecoveryRecord(db, username);
      if (!record || !record.pinHash) throw new Error("Data pemulihan tidak cocok atau tidak tersedia.");
      const now = new Date();
      if (record.lockedUntil && Date.parse(record.lockedUntil) > now.getTime()) {
        throw new Error("Pemulihan dikunci sementara karena terlalu banyak percobaan. Coba lagi 15 menit kemudian.");
      }
      const file = await chooseRecoveryFile();
      const suppliedHash = recoverySecretHash(file.secret);
      const expected = Buffer.from(record.secretHash, "hex");
      const supplied = Buffer.from(suppliedHash, "hex");
      const fileMatches = file.username.toLowerCase() === record.username.toLowerCase() &&
        file.userId === record.userId && expected.length === supplied.length &&
        timingSafeEqual(expected, supplied);
      const pinMatches = await verifyLocalPin(pin, record.pinHash);
      if (!fileMatches || !pinMatches) {
        await recordLocalRecoveryFailure(db, record.userId, now.toISOString());
        throw new Error("File pemulihan atau PIN tidak sesuai.");
      }
      const nextSecret = randomBytes(32).toString("hex");
      await saveRecoveryFile(record.username, record.userId, nextSecret);
      await resetLocalCredentials(db, {
        userId: record.userId, passwordHash: await hashLocalPassword(newPassword),
        pinHash: await hashLocalPin(newPin), secretHash: recoverySecretHash(nextSecret),
        now: new Date().toISOString(),
      });
      stopLinks(); localSession = null;
      loginFailures.delete(username);
      return { success: true as const };
    },
    "auth:login": async (raw) => {
      await ensureLicensed();
      const value = inputObject(raw);
      const username = requiredText(value.username, "Username", 3, 60).toLowerCase();
      const password = requiredText(value.password, "Kata sandi", 1, 256);
      const key = username.toLowerCase();
      const nowMs = Date.now();
      const previous = loginFailures.get(key);
      if (previous && nowMs - previous.firstAt < LOGIN_WINDOW_MS && previous.count >= LOGIN_MAX_ATTEMPTS) {
        throw new Error("Terlalu banyak percobaan. Coba lagi 15 menit kemudian.");
      }
      if (!previous || nowMs - previous.firstAt >= LOGIN_WINDOW_MS) loginFailures.set(key, { count: 0, firstAt: nowMs });

      const db: SqliteMigrationAdapter = requireDatabase();
      const user = await authenticateLocalUser(db, username, password);
      if (!user) {
        const attempts = loginFailures.get(key)!;
        attempts.count += 1;
        throw new Error("Username atau kata sandi tidak sesuai.");
      }
      loginFailures.delete(key);
      const memberships = await db.query<{ tenant_id: string; business_name: string; branch_id: string; branch_name: string }>(
        `SELECT tu.tenant_id, t.name AS business_name, b.id AS branch_id, b.name AS branch_name
         FROM tenant_users tu
         JOIN tenants t ON t.id = tu.tenant_id
         JOIN branches b ON b.tenant_id=tu.tenant_id AND (tu.all_branches=1 OR EXISTS(
           SELECT 1 FROM tenant_user_branches tub WHERE tub.tenant_id=tu.tenant_id
           AND tub.tenant_user_id=tu.id AND tub.branch_id=b.id))
         WHERE tu.user_id = ? AND tu.status = 'active' AND t.status = 'active' AND b.status = 'active'
         ORDER BY b.created_at ASC LIMIT 1;`,
        [user.id],
      );
      const membership = memberships[0];
      if (!membership) throw new Error("Akun belum terhubung ke usaha dan cabang aktif.");
      stopLinks();localSession = {
        user: { id: user.id, username: user.username, fullName: user.fullName },
        tenantId: membership.tenant_id, branchId: membership.branch_id,
        businessName: membership.business_name, branchName: membership.branch_name,
      };
      try {
        await expireLocalLoyaltyPoints(db, { tenantId: membership.tenant_id, now: new Date().toISOString() });
      } catch (error) {
        console.error("Bizni loyalty expiry processing failed:", error);
      }
      return { success: true as const, user: localSession.user, businessName: localSession.businessName, branchName: localSession.branchName, branchId: localSession.branchId };
    },
    "auth:logout": () => { stopLinks(); localSession = null; return { success: true as const }; },
    "auth:get-session": () => sessionOutput(),
  }, (sender) => mainWindow?.webContents === sender);
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280, height: 820, minWidth: 720, minHeight: 600, show: false,
    webPreferences: {
      preload: join(currentDirectory, "../preload/index.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  mainWindow = window;
  let stalledAt=0;
  window.on("unresponsive",()=>{stalledAt=performance.now();diagnostics.incident("UI_UNRESPONSIVE");});
  window.on("responsive",()=>{if(stalledAt) diagnostics.incident("UI_RECOVERED ms="+Math.round(performance.now()-stalledAt));stalledAt=0;});
  window.webContents.on("render-process-gone",(_,details)=>diagnostics.incident("RENDER_GONE "+details.reason+" code="+details.exitCode));
  window.webContents.on("did-fail-load",(_,code)=>diagnostics.incident("LOAD_FAILED "+code));
  window.once("closed", () => { if (mainWindow === window) {stopLinks();mainWindow = undefined;} });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    const rendererUrl = process.env.ELECTRON_RENDERER_URL;
    if (rendererUrl && url.startsWith(rendererUrl)) return;
    if (!rendererUrl && url.startsWith("file://")) return;
    event.preventDefault();
  });
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void window.loadFile(join(currentDirectory, "../renderer/index.html"));
}

app.whenReady().then(async () => {
  diagnostics=startDiagnostics(app.getPath("userData"),app.getVersion());
  ipcMain.on("diagnostics:event",(event,kind,line)=>{
    if(event.sender!==mainWindow?.webContents || !["UI_ERROR","UI_REJECTION","UI_GAP"].includes(kind))return;
    diagnostics.incident(kind+" "+(Number.isSafeInteger(line)?line:0));
  });
  app.on("child-process-gone",(_,details)=>diagnostics.incident("PROCESS_GONE "+details.type+" "+details.reason));
  try { await diagnostics.observe("database:init",initializeLocalDatabase); }
  catch (error) { databaseStatus = "error"; console.error("Bizni local database initialization failed:", error); }
  backups = new DailyBackups(join(app.getPath("userData"), "Backup"), localDatabasePath(), validateLocalBackup);
  const checkBackup = () => {
    if (databaseStatus === "ready") void diagnostics.observe("daily:backup",()=>backups.refresh("tick")).catch(error => console.error("Backup harian gagal", error));
  };
  checkBackup();
  const timer = setInterval(checkBackup, 15 * 60_000);
  app.once("before-quit", () => clearInterval(timer));
  createWindow();
  await registerApplicationIpc();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("before-quit", () => { stopLinks(); localSession = null; disposeIpc?.(); database?.close(); database = undefined; diagnostics?.close(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
