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
  private savepointSequence = 0;

  constructor(path: string, options: { readOnly?: boolean } = {}) {
    this.database = new DatabaseSync(path, options.readOnly ? { readOnly: true } : undefined);
    // Backup validation must never modify the source file or create WAL sidecars.
    // Writable operational connections use WAL + FULL durability.
    if (!options.readOnly) {
      // SQLite automatically keeps in-memory databases in MEMORY journal mode.
      this.database.exec("PRAGMA journal_mode = WAL;");
      this.database.exec("PRAGMA synchronous = FULL;");
      this.database.exec("PRAGMA wal_autocheckpoint = 1000;");
    }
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
      if (this.transactionContext.getStore() !== this.transactionOwner) {
        throw new Error("Koneksi SQLite sedang dipakai transaksi lain; transaksi paralel ditolak.");
      }
      const savepoint = "bizni_nested_" + (++this.savepointSequence);
      this.database.exec("SAVEPOINT " + savepoint + ";");
      try {
        const result = await work();
        this.database.exec("RELEASE SAVEPOINT " + savepoint + ";");
        return result;
      } catch (error) {
        try {
          this.database.exec("ROLLBACK TO SAVEPOINT " + savepoint + ";");
          this.database.exec("RELEASE SAVEPOINT " + savepoint + ";");
        } catch {
          // Preserve the original nested transaction error.
        }
        throw error;
      }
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
