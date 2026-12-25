import { backup, DatabaseSync } from "node:sqlite";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type BackupAction = "status" | "enable" | "disable" | "open";
export interface BackupStatus {
  enabled: boolean;
  latest: string | null;
  count: number;
  safetyCount: number;
  warning: string | null;
}

const daily = /^harian-\d{4}-\d\d-\d\d\.bizni-backup$/;
const safety = /^sebelum-pemulihan-[0-9T.-]+Z-[a-f0-9-]{36}\.bizni-backup$/;

export class DailyBackups {
  private busy = false;
  private checkedDay = "";
  private warning: string | null = null;
  constructor(
    readonly folder: string,
    private source: string,
    private validate: (path: string) => Promise<number>,
  ) {}

  async exclusive<T>(task: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error("Backup atau pemulihan sedang berjalan. Coba kembali sebentar lagi.");
    this.busy = true;
    try { return await task(); } finally { this.busy = false; }
  }

  private async files() {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    return (await readdir(this.folder, { withFileTypes: true }))
      .filter(entry => entry.isFile()).map(entry => entry.name).sort();
  }

  private async enabled() {
    try { return (await readFile(join(this.folder, "jadwal"), "utf8")) === "daily-v1"; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw e;
    }
  }

  async status(): Promise<BackupStatus> {
    const files = await this.files();
    const days = files.filter(name => daily.test(name));
    return { enabled: await this.enabled(), latest: days.at(-1)?.slice(7,17) ?? null,
      count: days.length, safetyCount: files.filter(name => safety.test(name)).length, warning: this.warning };
  }

  // Use an independent SQLite reader so the cashier can continue writing in WAL mode.
  private async snapshot(name: string) {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    const temp = join(this.folder, randomUUID() + ".tmp");
    try {
      const reader = new DatabaseSync(this.source, { readOnly: true });
      try { await backup(reader, temp); } finally { reader.close(); }
      await this.validate(temp);
      await rename(temp, join(this.folder, name));
    } finally {
      await Promise.all(["", "-wal", "-shm"].map(suffix =>
        rm(temp + suffix, { force: true }).catch(() => undefined)));
    }
  }

  // Caller holds the exclusive lock through database replacement and reopening.
  async beforeRestore() {
    await this.snapshot("sebelum-pemulihan-" + new Date().toISOString().replaceAll(":", "-") +
      "-" + randomUUID() + ".bizni-backup");
  }

  async refresh(action: "enable" | "disable" | "tick", now = new Date()) {
    if (action === "tick" && this.busy) return;
    await this.exclusive(async () => {
      const flag = join(this.folder, "jadwal");
      if (action === "disable") {
        await rm(flag, { force: true });
        this.warning = null;
        return;
      }
      try {
        if (action === "tick" && !await this.enabled()) return;
        const date = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0,10);
        const name = "harian-" + date + ".bizni-backup";
        const days = (await this.files()).filter(file => daily.test(file));
        if (!days.includes(name)) {
          await this.snapshot(name);
          // Protect today's copy even if the system clock was set back.
          for (const old of days.slice(0, Math.max(0, days.length - 6))) {
            await rm(join(this.folder, old));
          }
        } else if (action === "enable" || this.checkedDay !== name) {
          await this.validate(join(this.folder, name));
        }
        this.checkedDay = name;
        if (action === "enable") await writeFile(flag, "daily-v1", { mode: 0o600 });
        this.warning = null;
      } catch (error) {
        this.warning = "Backup harian bermasalah. Periksa ruang kosong dan izin folder backup.";
        throw error;
      }
    });
  }
}
