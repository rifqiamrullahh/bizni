import { afterEach, describe, expect, it } from "vitest";
import { NodeSqliteAdapter } from "./node-sqlite";

describe("NodeSqliteAdapter", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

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
});
