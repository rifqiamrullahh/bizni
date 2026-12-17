import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeSqliteAdapter } from "../../../../packages/database/src/node-sqlite";
import { applyMigrations } from "../../../../packages/database/src/migrations";
import { readSqliteMigrations } from "../../../../packages/database/src/migration-files";

const currentDirectory = fileURLToPath(new URL(".", import.meta.url));
let database: NodeSqliteAdapter | undefined;
let databaseStatus: "starting" | "ready" | "error" = "starting";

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

  ipcMain.handle("bizni:app-status", () => ({
    version: app.getVersion(),
    database: databaseStatus,
    mode: "standalone-local",
  }));

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  database?.close();
  database = undefined;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});