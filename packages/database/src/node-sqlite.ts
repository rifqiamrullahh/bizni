import { DatabaseSync } from "node:sqlite";
import type { SqliteMigrationAdapter, SqliteValue } from "./migrations";

/**
 * Node/Electron main-process SQLite adapter.
 *
 * The adapter deliberately exposes no filesystem path to renderer code.
 * Use one instance per application database connection and keep it in the
 * Electron main process. Android must provide its own Capacitor adapter.
 */
export class NodeSqliteAdapter implements SqliteMigrationAdapter {
  private readonly database: DatabaseSync;
  private transactionActive = false;

  constructor(path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON;");
    this.database.exec("PRAGMA busy_timeout = 5000;");
  }

  async exec(sql: string): Promise<void> {
    this.database.exec(sql);
  }

  async query<T extends Record<string, unknown>>(
    sql: string,
    parameters: readonly SqliteValue[] = [],
  ): Promise<T[]> {
    const statement = this.database.prepare(sql);
    return statement.all(...(parameters as never[])) as T[];
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.transactionActive) {
      throw new Error("Transaksi SQLite bertingkat tidak didukung; gunakan satu transaksi terluar.");
    }

    this.database.exec("BEGIN IMMEDIATE;");
    this.transactionActive = true;
    try {
      const result = await work();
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
      this.transactionActive = false;
    }
  }

  close(): void {
    if (this.transactionActive) {
      throw new Error("Tidak dapat menutup database saat transaksi berlangsung.");
    }
    this.database.close();
  }
}
