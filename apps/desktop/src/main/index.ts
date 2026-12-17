import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  registerDesktopIpc,
  type DesktopIpcMainPort,
} from "../../../../packages/database/src/desktop-ipc";
import { NodeSqliteAdapter } from "../../../../packages/database/src/node-sqlite";
import { applyMigrations } from "../../../../packages/database/src/migrations";
import { readSqliteMigrations } from "../../../../packages/database/src/migration-files";

const currentDirectory = fileURLToPath(new URL(".", import.meta.url));
let database: NodeSqliteAdapter | undefined;
let databaseStatus: "starting" | "ready" | "error" = "starting";
let mainWindow: BrowserWindow | undefined;
let disposeIpc: (() => void) | undefined;

function migrationDirectory(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, "sqlite", "migrations");
  }
  return resolve(currentDirectory, "../../../../packages/database/sqlite/migrations");
}

async function initializeLocalDatabase(): Promise<void> {
  const databasePath = join(app.getPath("userData"), "bizni.sqlite");
  database = new NodeSqliteAdapter(databasePath);
  const migrations = await readSqliteMigrations(migrationDirectory());
  await applyMigrations(database, migrations);
  databaseStatus = "ready";
}

function registerApplicationIpc(): void {
  const port: DesktopIpcMainPort = {
    handle(channel, listener) {
      ipcMain.handle(channel, (event, input) => listener({ sender: event.sender }, input));
    },
    removeHandler(channel) {
      ipcMain.removeHandler(channel);
    },
  };

  disposeIpc = registerDesktopIpc(port, {
    "app:get-version": () => ({
      version: app.getVersion(),
      platform: process.platform,
    }),
    "database:get-status": async () => {
      if (!database || databaseStatus !== "ready") {
        return { ready: false, schemaVersion: 0 };
      }
      const rows = await database.query<{ schemaVersion: number | null }>(
        "SELECT MAX(version) AS schemaVersion FROM schema_migrations;",
      );
      return {
        ready: true,
        schemaVersion: Number(rows[0]?.schemaVersion ?? 0),
      };
    },
  }, (sender) => mainWindow?.webContents === sender);
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    webPreferences: {
      preload: join(currentDirectory, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  mainWindow = window;

  window.once("closed", () => {
    if (mainWindow === window) mainWindow = undefined;
  });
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

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(currentDirectory, "../renderer/index.html"));
  }
}

app.whenReady().then(async () => {
  try {
    await initializeLocalDatabase();
  } catch (error) {
    databaseStatus = "error";
    console.error("Bizni local database initialization failed:", error);
  }

  createWindow();
  registerApplicationIpc();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  disposeIpc?.();
  database?.close();
  database = undefined;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
