import { afterEach, describe, expect, it } from "vitest";
import { initializeBizniDatabase, loadSqliteMigrations } from "./migration-catalog";
import { NodeSqliteAdapter } from "./node-sqlite";

describe("Bizni SQLite migration catalog", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("loads all ordered migration files and applies them idempotently", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const migrations = loadSqliteMigrations();
    expect(migrations.map((migration) => migration.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);

    const first = await initializeBizniDatabase(database, () => "2026-12-17T00:00:00.000Z");
    const second = await initializeBizniDatabase(database);

    expect(first).toEqual({ currentVersion: 22, applied: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22] });
    expect(second).toEqual({ currentVersion: 22, applied: [] });
    expect(await database.query<{ count: number }>("SELECT COUNT(*) AS count FROM schema_migrations;"))
      .toEqual([{ count: 22 }]);
    expect(await database.query<{ foreign_keys: number }>("PRAGMA foreign_keys;"))
      .toEqual([{ foreign_keys: 1 }]);
  });
});
