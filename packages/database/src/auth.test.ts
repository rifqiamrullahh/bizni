import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { authenticateLocalUser } from "./auth";
import { hashLocalPassword } from "./credentials";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";

describe("local user authentication", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("authenticates active users case-insensitively and records login time", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const passwordHash = await hashLocalPassword("KataSandi-Aman-123");
    await database.query(
      `INSERT INTO profiles(id, username, full_name, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id;`,
      ["user-1", "pemilik", "Pemilik Toko", passwordHash, "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"],
    );

    expect(await authenticateLocalUser(database, "PEMILIK", "KataSandi-Aman-123", "2026-12-17T10:00:00.000Z"))
      .toEqual({ id: "user-1", username: "pemilik", fullName: "Pemilik Toko", phone: null });
    expect(await database.query("SELECT last_login_at FROM profiles WHERE id = 'user-1';"))
      .toEqual([{ last_login_at: "2026-12-17T10:00:00.000Z" }]);
    expect(await authenticateLocalUser(database, "pemilik", "password-salah")).toBeNull();
    expect(await authenticateLocalUser(database, "tidak-ada", "password-salah")).toBeNull();
  });

  it("does not authenticate disabled accounts", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const passwordHash = await hashLocalPassword("KataSandi-Aman-123");
    await database.query(
      `INSERT INTO profiles(id, username, full_name, password_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'disabled', ?, ?) RETURNING id;`,
      ["user-2", "kasir", "Kasir", passwordHash, "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"],
    );
    expect(await authenticateLocalUser(database, "kasir", "KataSandi-Aman-123")).toBeNull();
  });
});
