import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations, type SqliteMigrationAdapter, type SqliteValue } from "./migrations";

const foundationSql = readFileSync(
  fileURLToPath(new URL("../sqlite/migrations/0001_local_foundation.sql", import.meta.url)),
  "utf8",
);

function adapterFor(db: DatabaseSync): SqliteMigrationAdapter {
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async query<T extends Record<string, unknown>>(sql: string, parameters: readonly SqliteValue[] = []) {
      return db.prepare(sql).all(...(parameters as readonly SQLInputValue[])) as T[];
    },
    async transaction<T>(work: () => Promise<T>) {
      db.exec("BEGIN IMMEDIATE;");
      try {
        const result = await work();
        db.exec("COMMIT;");
        return result;
      } catch (error) {
        db.exec("ROLLBACK;");
        throw error;
      }
    },
  };
}

describe("SQLite migration runner", () => {
  let db: DatabaseSync | undefined;
  afterEach(() => db?.close());

  it("applies migrations once and reports the current version", async () => {
    db = new DatabaseSync(":memory:");
    const adapter = adapterFor(db);
    const migrations = [{ version: 1, name: "local_foundation", sql: foundationSql }];

    const first = await applyMigrations(adapter, migrations, () => "2026-12-17T00:00:00.000Z");
    const second = await applyMigrations(adapter, migrations);

    expect(first).toEqual({ currentVersion: 1, applied: [1] });
    expect(second).toEqual({ currentVersion: 1, applied: [] });
    expect(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get()).toEqual({ count: 1 });
  });

  it("rolls back a failed migration and does not record it", async () => {
    db = new DatabaseSync(":memory:");
    const adapter = adapterFor(db);
    const migrations = [{
      version: 1,
      name: "broken",
      sql: "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL); CREATE TABLE should_rollback (id INTEGER); SELECT * FROM missing_table;",
    }];

    await expect(applyMigrations(adapter, migrations)).rejects.toThrow();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    expect(tables.map((row) => row.name)).not.toContain("should_rollback");
    expect(tables.map((row) => row.name)).not.toContain("schema_migrations");
  });

  it("rejects a database created by a newer app version", async () => {
    db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);");
    db.prepare("INSERT INTO schema_migrations VALUES (1, 'foundation', '2026-12-17T00:00:00.000Z')").run();

    await expect(applyMigrations(adapterFor(db), [])).rejects.toThrow(/lebih baru/);
  });

  it("rejects migration lists with gaps or duplicates", async () => {
    db = new DatabaseSync(":memory:");
    await expect(applyMigrations(adapterFor(db), [
      { version: 2, name: "second", sql: "SELECT 1;" },
    ])).rejects.toThrow(/tidak berurutan/);
    await expect(applyMigrations(adapterFor(db), [
      { version: 1, name: "first", sql: "SELECT 1;" },
      { version: 1, name: "duplicate", sql: "SELECT 1;" },
    ])).rejects.toThrow(/duplikat/);
  });
});
