import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeSqliteAdapter } from "./node-sqlite";

describe("NodeSqliteAdapter", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("uses WAL journaling and FULL synchronous durability for file databases", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bizni-sqlite-"));
    const db = new NodeSqliteAdapter(join(directory, "bizni.sqlite"));
    database = db;
    try {
      const journal = await db.query<{ journal_mode: string }>("PRAGMA journal_mode;");
      const synchronous = await db.query<{ synchronous: number }>("PRAGMA synchronous;");
      const checkpoint = await db.query<{ wal_autocheckpoint: number }>("PRAGMA wal_autocheckpoint;");
      expect(journal[0]?.journal_mode).toBe("wal");
      expect(Number(synchronous[0]?.synchronous)).toBe(2);
      expect(Number(checkpoint[0]?.wal_autocheckpoint)).toBe(1000);
    } finally {
      db.close();
      database = undefined;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("recovers committed WAL data and discards an interrupted transaction after reopen", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bizni-sqlite-reopen-"));
    const path = join(directory, "bizni.sqlite");
    const first = new NodeSqliteAdapter(path);
    database = first;
    try {
      await first.exec("CREATE TABLE durable_sales (id TEXT PRIMARY KEY, amount INTEGER NOT NULL) STRICT;");
      await first.transaction(async () => {
        await first.exec("INSERT INTO durable_sales (id, amount) VALUES ('committed-sale', 125000);");
      });
      await expect(first.transaction(async () => {
        await first.exec("INSERT INTO durable_sales (id, amount) VALUES ('interrupted-sale', 99000);");
        await first.exec("INSERT INTO durable_sales (id, amount) VALUES ('interrupted-sale', 100000);");
      })).rejects.toThrow();
      first.close();
      database = undefined;

      const reopened = new NodeSqliteAdapter(path);
      database = reopened;
      expect(await reopened.query("SELECT id, amount FROM durable_sales ORDER BY id;"))
        .toEqual([{ id: "committed-sale", amount: 125000 }]);
      expect(await reopened.query("PRAGMA integrity_check;"))
        .toEqual([{ integrity_check: "ok" }]);
    } finally {
      database?.close();
      database = undefined;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("enables foreign keys and executes parameterized queries", async () => {
    const db = new NodeSqliteAdapter(":memory:");
    database = db;
    await db.exec("CREATE TABLE sample (id TEXT PRIMARY KEY, amount INTEGER NOT NULL) STRICT;");
    await db.exec("CREATE TABLE child (parent_id TEXT REFERENCES sample(id)) STRICT;");
    await db.exec("INSERT INTO sample (id, amount) VALUES ('one', 10);");

    const rows = await db.query<{ id: string; amount: number }>(
      "SELECT id, amount FROM sample WHERE id = ?;",
      ["one"],
    );
    const pragma = await db.query<{ foreign_keys: number }>("PRAGMA foreign_keys;");

    expect(rows).toEqual([{ id: "one", amount: 10 }]);
    expect(pragma[0]?.foreign_keys).toBe(1);
    await expect(db.exec("INSERT INTO child (parent_id) VALUES ('missing');"))
      .rejects.toThrow();
  });

  it("rolls back failed work and commits successful work", async () => {
    const db = new NodeSqliteAdapter(":memory:");
    database = db;
    await db.exec("CREATE TABLE sample (id TEXT PRIMARY KEY) STRICT;");

    await expect(db.transaction(async () => {
      await db.exec("INSERT INTO sample (id) VALUES ('rolled-back');");
      throw new Error("abort");
    })).rejects.toThrow("abort");

    expect(await db.query("SELECT id FROM sample;")).toEqual([]);

    await db.transaction(async () => {
      await db.exec("INSERT INTO sample (id) VALUES ('committed');");
    });
    expect(await db.query("SELECT id FROM sample;")).toEqual([{ id: "committed" }]);
  });


  it("rejects unrelated operations while an async transaction owns the connection", async () => {
    const db = new NodeSqliteAdapter(":memory:");
    database = db;
    await db.exec("CREATE TABLE sample (id TEXT PRIMARY KEY) STRICT;");

    let announceStarted!: () => void;
    let releaseTransaction!: () => void;
    const started = new Promise<void>((resolve) => { announceStarted = resolve; });
    const gate = new Promise<void>((resolve) => { releaseTransaction = resolve; });

    const transaction = db.transaction(async () => {
      await db.exec("INSERT INTO sample (id) VALUES ('inside-before');");
      announceStarted();
      await gate;
      await db.exec("INSERT INTO sample (id) VALUES ('inside-after');");
    });

    await started;
    await expect(db.exec("INSERT INTO sample (id) VALUES ('outside');"))
      .rejects.toThrow(/transaksi lain/);
    await expect(db.transaction(async () => undefined))
      .rejects.toThrow(/transaksi lain/);

    releaseTransaction();
    await transaction;
    expect(await db.query("SELECT id FROM sample ORDER BY id;"))
      .toEqual([{ id: "inside-after" }, { id: "inside-before" }]);
  });

  it("supports nested savepoints and rolls back only the failed nested unit", async () => {
    const db = new NodeSqliteAdapter(":memory:");
    database = db;
    await db.exec("CREATE TABLE sample (id TEXT PRIMARY KEY) STRICT;");

    await db.transaction(async () => {
      await db.exec("INSERT INTO sample (id) VALUES ('outer-before');");
      await expect(db.transaction(async () => {
        await db.exec("INSERT INTO sample (id) VALUES ('nested-rolled-back');");
        throw new Error("nested abort");
      })).rejects.toThrow("nested abort");
      await db.transaction(async () => {
        await db.exec("INSERT INTO sample (id) VALUES ('nested-committed');");
      });
      await db.exec("INSERT INTO sample (id) VALUES ('outer-after');");
    });

    expect(await db.query("SELECT id FROM sample ORDER BY id;")).toEqual([
      { id: "nested-committed" },
      { id: "outer-after" },
      { id: "outer-before" },
    ]);
  });
  it("opens backup inspection connections read-only without allowing writes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bizni-sqlite-readonly-"));
    const path = join(directory, "backup.sqlite");
    const writable = new NodeSqliteAdapter(path);
    await writable.exec("CREATE TABLE sample (id TEXT PRIMARY KEY) STRICT;");
    writable.close();

    const readonly = new NodeSqliteAdapter(path, { readOnly: true });
    database = readonly;
    try {
      expect(await readonly.query("SELECT name FROM sqlite_master WHERE type='table' AND name='sample';"))
        .toEqual([{ name: "sample" }]);
      await expect(readonly.exec("INSERT INTO sample (id) VALUES ('blocked');"))
        .rejects.toThrow();
    } finally {
      readonly.close();
      database = undefined;
      await rm(directory, { recursive: true, force: true });
    }
  });

});
