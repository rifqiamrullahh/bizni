import { NodeSqliteAdapter } from "./node-sqlite";
import { initializeBizniDatabase } from "./migration-catalog";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { restoreDatabaseFile } from "./restore";

describe("restoreDatabaseFile", () => {
  let directory: string | undefined;

  async function setup(sourceContent = "backup", targetContent = "original") {
    directory = await mkdtemp(join(tmpdir(), "bizni-restore-"));
    const source = join(directory, "backup.bizni-backup");
    const target = join(directory, "bizni.sqlite");
    await writeFile(source, sourceContent);
    await writeFile(target, targetContent);
    return { source, target };
  }

  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("restores an actual migrated WAL database from a VACUUM snapshot", async () => {
    directory = await mkdtemp(join(tmpdir(), "bizni-sqlite-"));
    const target = join(directory,"live.sqlite");
    const source = join(directory,"snapshot.bizni-backup");
    let db = new NodeSqliteAdapter(target);
    try {
      await initializeBizniDatabase(db);
      await db.exec("CREATE TABLE probe(value TEXT); INSERT INTO probe VALUES ('before');");
      await db.exec("VACUUM INTO '" + source.replaceAll("'","''") + "';");
      await db.exec("UPDATE probe SET value='after';");
      await restoreDatabaseFile(source,target,{
        async validate(path) {
          const copy = new NodeSqliteAdapter(path,{readOnly:true});
          try {
            expect(await copy.query("PRAGMA integrity_check")).toEqual([{integrity_check:"ok"}]);
            expect(await copy.query("PRAGMA foreign_key_check")).toEqual([]);
          } finally { copy.close(); }
        },
        closeDatabase: () => db.close(),
        async reopenDatabase() { db = new NodeSqliteAdapter(target); }
      });
      expect((await initializeBizniDatabase(db)).applied).toEqual([]);
      expect(await db.query("SELECT value FROM probe")).toEqual([{value:"before"}]);
    } finally { db.close(); }
  });

  it("validates, installs and reopens a replacement before removing rollback", async () => {
    const { source, target } = await setup();
    const validate = vi.fn(async () => undefined);
    const closeDatabase = vi.fn();
    const reopenDatabase = vi.fn(async () => undefined);

    await restoreDatabaseFile(source, target, { validate, closeDatabase, reopenDatabase });

    expect(await readFile(target, "utf8")).toBe("backup");
    expect(validate).toHaveBeenCalledTimes(2);
    expect(closeDatabase).toHaveBeenCalledOnce();
    expect(reopenDatabase).toHaveBeenCalledOnce();
  });

  it("rejects an invalid backup before closing or changing the active database", async () => {
    const { source, target } = await setup();
    const validate = vi.fn(async (path: string) => {
      if (path === source) throw new Error("backup tidak valid");
    });
    const closeDatabase = vi.fn();
    const reopenDatabase = vi.fn(async () => undefined);

    await expect(restoreDatabaseFile(source, target, {
      validate, closeDatabase, reopenDatabase,
    })).rejects.toThrow("backup tidak valid");

    expect(await readFile(target, "utf8")).toBe("original");
    expect(closeDatabase).not.toHaveBeenCalled();
    expect(reopenDatabase).not.toHaveBeenCalled();
  });

  it("keeps the active database untouched when staged validation fails", async () => {
    const { source, target } = await setup();
    const validate = vi.fn(async (path: string) => {
      if (path !== source) throw new Error("salinan backup rusak");
    });
    const closeDatabase = vi.fn();
    const reopenDatabase = vi.fn(async () => undefined);

    await expect(restoreDatabaseFile(source, target, {
      validate, closeDatabase, reopenDatabase,
    })).rejects.toThrow("salinan backup rusak");

    expect(await readFile(target, "utf8")).toBe("original");
    expect(closeDatabase).not.toHaveBeenCalled();
    expect(reopenDatabase).not.toHaveBeenCalled();
  });

  it("restores the original file if the replacement database cannot reopen", async () => {
    const { source, target } = await setup();
    const reopenDatabase = vi.fn()
      .mockRejectedValueOnce(new Error("replacement gagal dibuka"))
      .mockResolvedValueOnce(undefined);

    await expect(restoreDatabaseFile(source, target, {
      validate: async () => undefined,
      closeDatabase: () => undefined,
      reopenDatabase,
    })).rejects.toThrow("replacement gagal dibuka");

    expect(await readFile(target, "utf8")).toBe("original");
    expect(reopenDatabase).toHaveBeenCalledTimes(2);
  });

  it("does not allow restoring the active database onto itself", async () => {
    const { target } = await setup();
    const validate = vi.fn(async () => undefined);

    await expect(restoreDatabaseFile(target, target, {
      validate,
      closeDatabase: () => undefined,
      reopenDatabase: async () => undefined,
    })).rejects.toThrow("database yang sedang digunakan");
    expect(validate).not.toHaveBeenCalled();
  });
  it("moves old SQLite sidecars away from the restored database", async () => {
    const { source, target } = await setup();
    await writeFile(target + "-wal", "old wal");
    await writeFile(target + "-shm", "old shm");

    await restoreDatabaseFile(source, target, {
      validate: async () => undefined,
      closeDatabase: () => undefined,
      reopenDatabase: async () => undefined,
    });

    expect(await readFile(target, "utf8")).toBe("backup");
    await expect(readFile(target + "-wal", "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(target + "-shm", "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("restores the original SQLite sidecars when replacement reopen fails", async () => {
    const { source, target } = await setup();
    await writeFile(target + "-wal", "original wal");
    await writeFile(target + "-shm", "original shm");
    const reopenDatabase = vi.fn()
      .mockRejectedValueOnce(new Error("replacement gagal dibuka"))
      .mockResolvedValueOnce(undefined);

    await expect(restoreDatabaseFile(source, target, {
      validate: async () => undefined,
      closeDatabase: () => undefined,
      reopenDatabase,
    })).rejects.toThrow("replacement gagal dibuka");

    expect(await readFile(target, "utf8")).toBe("original");
    expect(await readFile(target + "-wal", "utf8")).toBe("original wal");
    expect(await readFile(target + "-shm", "utf8")).toBe("original shm");
  });

  it("does not reopen a database when closing the active handle fails", async () => {
    const { source, target } = await setup();
    await writeFile(target + "-wal", "original wal");
    await writeFile(target + "-shm", "original shm");
    const reopenDatabase = vi.fn(async () => undefined);

    await expect(restoreDatabaseFile(source, target, {
      validate: async () => undefined,
      closeDatabase: async () => { throw new Error("database masih digunakan"); },
      reopenDatabase,
    })).rejects.toThrow("database masih digunakan");

    expect(await readFile(target, "utf8")).toBe("original");
    expect(await readFile(target + "-wal", "utf8")).toBe("original wal");
    expect(await readFile(target + "-shm", "utf8")).toBe("original shm");
    expect(reopenDatabase).not.toHaveBeenCalled();
  });

});
