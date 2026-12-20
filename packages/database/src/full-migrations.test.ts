import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { NodeSqliteAdapter } from "./node-sqlite";
import { readSqliteMigrations } from "./migration-files";

describe("full local SQLite schema", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("loads and applies all numbered migrations idempotently", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    const migrations = await readSqliteMigrations(directory);

    const first = await applyMigrations(database, migrations, () => "2026-12-17T00:00:00.000Z");
    const second = await applyMigrations(database, migrations);

    expect(first.currentVersion).toBe(16);
    expect(first.applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(second).toEqual({ currentVersion: 16, applied: [] });
    expect(await database.query("SELECT version FROM schema_migrations ORDER BY version;"))
      .toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }, { version: 5 }, { version: 6 }, { version: 7 }, { version: 8 }, { version: 9 }, { version: 10 }, { version: 11 }, { version: 12 }, { version: 13 }, { version: 14 }, { version: 15 }, { version: 16 }]);
  });
});
