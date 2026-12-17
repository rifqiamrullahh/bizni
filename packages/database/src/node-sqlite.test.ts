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

  it("rejects nested transactions instead of silently breaking atomicity", async () => {
    const db = new NodeSqliteAdapter(":memory:");
    database = db;
    await expect(db.transaction(async () => {
      await db.transaction(async () => undefined);
    })).rejects.toThrow(/bertingkat/);
  });
});
