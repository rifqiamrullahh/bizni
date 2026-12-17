import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import type { SqliteMigrationAdapter, SqliteValue } from "./migrations";

/**
 * Node/Electron main-process SQLite adapter.
 * Keep one instance in the Electron main process; never expose it to renderer code.
 */
export class NodeSqliteAdapter implements SqliteMigrationAdapter {
  private readonly database: DatabaseSync;
  private readonly transactionContext = new AsyncLocalStorage<symbol>();
  private transactionOwner: symbol | null = null;

  constructor(path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON;");
    this.database.exec("PRAGMA busy_timeout = 5000;");
  }

  private assertConnectionAccess(): void {
    if (this.transactionOwner && this.transactionContext.getStore() !== this.transactionOwner) {
      throw new Error("Koneksi SQLite sedang dipakai transaksi lain; operasi paralel ditolak.");
    }
  }

  async exec(sql: string): Promise<void> {
    this.assertConnectionAccess();
    this.database.exec(sql);
  }

  async query<T extends Record<string, unknown>>(
    sql: string,
    parameters: readonly SqliteValue[] = [],
  ): Promise<T[]> {
    this.assertConnectionAccess();
    const statement = this.database.prepare(sql);
    return statement.all(...(parameters as never[])) as T[];
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.transactionOwner) {
      const message = this.transactionContext.getStore() === this.transactionOwner
        ? "Transaksi SQLite bertingkat tidak didukung; gunakan satu transaksi terluar."
        : "Koneksi SQLite sedang dipakai transaksi lain; transaksi paralel ditolak.";
      throw new Error(message);
    }

    const owner = Symbol("sqlite-transaction");
    this.database.exec("BEGIN IMMEDIATE;");
    this.transactionOwner = owner;
    try {
      const result = await this.transactionContext.run(owner, work);
      this.database.exec("COMMIT;");
      return result;
    } catch (error) {
      try {
        this.database.exec("ROLLBACK;");
      } catch {
        // Preserve the original transaction error.
      }
      throw error;
    } finally {
      this.transactionOwner = null;
    }
  }

  close(): void {
    if (this.transactionOwner) {
      throw new Error("Tidak dapat menutup database saat transaksi berlangsung.");
    }
    this.database.close();
  }
}
