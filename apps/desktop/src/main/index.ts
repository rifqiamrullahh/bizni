import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  registerDesktopIpc,
  type DesktopIpcMainPort,
} from "../../../../packages/database/src/desktop-ipc";
import { NodeSqliteAdapter } from "../../../../packages/database/src/node-sqlite";
import { applyMigrations, type SqliteMigrationAdapter } from "../../../../packages/database/src/migrations";
import { readSqliteMigrations } from "../../../../packages/database/src/migration-files";
import { hashLocalPassword } from "../../../../packages/database/src/credentials";
import { authenticateLocalUser } from "../../../../packages/database/src/auth";
import { isBizniInitialized, setupLocalBusiness } from "../../../../packages/database/src/setup";

const currentDirectory = fileURLToPath(new URL(".", import.meta.url));
let database: NodeSqliteAdapter | undefined;
let databaseStatus: "starting" | "ready" | "error" = "starting";
let mainWindow: BrowserWindow | undefined;
let disposeIpc: (() => void) | undefined;

interface LocalSession {
  user: { id: string; username: string; fullName: string };
  tenantId: string;
  branchId: string;
  businessName: string;
  branchName: string;
}
let localSession: LocalSession | null = null;
const loginFailures = new Map<string, { count: number; firstAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;

function migrationDirectory(): string {
  if (app.isPackaged) return join(process.resourcesPath, "sqlite", "migrations");
  return resolve(currentDirectory, "../../../../packages/database/sqlite/migrations");
}

async function initializeLocalDatabase(): Promise<void> {
  database = new NodeSqliteAdapter(join(app.getPath("userData"), "bizni.sqlite"));
  const migrations = await readSqliteMigrations(migrationDirectory());
  await applyMigrations(database, migrations);
  databaseStatus = "ready";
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
    branchName: localSession.branchName,
  };
}

async function registerApplicationIpc(): Promise<void> {
  const port: DesktopIpcMainPort = {
    handle(channel, listener) {
      ipcMain.handle(channel, (event, input) => listener({ sender: event.sender }, input));
    },
    removeHandler(channel) { ipcMain.removeHandler(channel); },
  };

  disposeIpc = registerDesktopIpc(port, {
    "app:get-version": () => ({ version: app.getVersion(), platform: process.platform }),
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
    "setup:create": async (raw) => {
      const value = inputObject(raw);
      const businessName = requiredText(value.businessName, "Nama usaha", 2, 120);
      const ownerName = requiredText(value.ownerName, "Nama pemilik", 2, 120);
      const username = requiredText(value.username, "Username", 3, 60).toLowerCase();
      const password = requiredText(value.password, "Kata sandi", 8, 256);
      const branchName = requiredText(value.branchName, "Nama cabang", 2, 120);
      const now = new Date().toISOString();
      const tenantId = randomUUID();
      const profileId = randomUUID();
      const branchId = randomUUID();
      await setupLocalBusiness(requireDatabase(), {
        tenantId, tenantName: businessName, businessType: "retail",
        profileId, username, fullName: ownerName, passwordHash: await hashLocalPassword(password),
        roleId: randomUUID(), tenantUserId: randomUUID(),
        branchId, branchCode: "PUSAT", branchName,
        warehouseId: randomUUID(), warehouseCode: "UTAMA", warehouseName: "Gudang Utama",
        storeName: businessName, paymentMethodIds: { cash: randomUUID(), transfer: randomUUID(), qris: randomUUID() },
        createdAt: now,
      });
      localSession = null;
      return { success: true as const };
    },
    "auth:login": async (raw) => {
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
         JOIN tenant_user_branches tub ON tub.tenant_id = tu.tenant_id AND tub.tenant_user_id = tu.id
         JOIN branches b ON b.tenant_id = tub.tenant_id AND b.id = tub.branch_id
         WHERE tu.user_id = ? AND tu.status = 'active' AND t.status = 'active' AND b.status = 'active'
         ORDER BY b.created_at ASC LIMIT 1;`,
        [user.id],
      );
      const membership = memberships[0];
      if (!membership) throw new Error("Akun belum terhubung ke usaha dan cabang aktif.");
      localSession = {
        user: { id: user.id, username: user.username, fullName: user.fullName },
        tenantId: membership.tenant_id, branchId: membership.branch_id,
        businessName: membership.business_name, branchName: membership.branch_name,
      };
      return { success: true as const, user: localSession.user, businessName: localSession.businessName, branchName: localSession.branchName };
    },
    "auth:logout": () => { localSession = null; return { success: true as const }; },
    "auth:get-session": () => sessionOutput(),
  }, (sender) => mainWindow?.webContents === sender);
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280, height: 820, minWidth: 960, minHeight: 640, show: false,
    webPreferences: {
      preload: join(currentDirectory, "../preload/index.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  mainWindow = window;
  window.once("closed", () => { if (mainWindow === window) mainWindow = undefined; });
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
  try { await initializeLocalDatabase(); }
  catch (error) { databaseStatus = "error"; console.error("Bizni local database initialization failed:", error); }
  createWindow();
  await registerApplicationIpc();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("before-quit", () => { localSession = null; disposeIpc?.(); database?.close(); database = undefined; });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
