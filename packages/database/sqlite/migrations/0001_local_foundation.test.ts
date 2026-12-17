import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const migration = readFileSync(
  fileURLToPath(new URL("./0001_local_foundation.sql", import.meta.url)),
  "utf8",
);

describe("SQLite foundation migration 0001", () => {
  let db: DatabaseSync | undefined;

  afterEach(() => db?.close());

  it("creates the local identity, authorization, branch and settings schema", () => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(migration);

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name);

    expect(tables).toEqual(
      expect.arrayContaining([
        "schema_migrations",
        "tenants",
        "profiles",
        "permissions",
        "roles",
        "role_permissions",
        "tenant_users",
        "branches",
        "tenant_user_branches",
        "warehouses",
        "store_settings",
      ]),
    );
  });

  it("enforces business ownership and one default warehouse per branch", () => {
    db = new DatabaseSync(":memory:");
    const database = db;
    database.exec("PRAGMA foreign_keys = ON;");
    database.exec(migration);

    database.prepare(
      "INSERT INTO tenants (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
    ).run("tenant-1", "Toko Contoh", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    db.prepare(
      "INSERT INTO profiles (id, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("user-1", "owner", "Pemilik", "argon2id-hash", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    db.prepare(
      "INSERT INTO roles (id, tenant_id, code, name, is_owner, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)",
    ).run("role-1", "tenant-1", "owner", "Pemilik", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    db.prepare(
      "INSERT INTO tenant_users (id, tenant_id, user_id, role_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("membership-1", "tenant-1", "user-1", "role-1", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    db.prepare(
      "INSERT INTO branches (id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("branch-1", "tenant-1", "PWT", "Purwokerto", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    const insertWarehouse = db.prepare(
      "INSERT INTO warehouses (id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insertWarehouse.run("warehouse-1", "tenant-1", "branch-1", "GD-PWT", "Gudang Utama", 1, "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    expect(() =>
      insertWarehouse.run("warehouse-2", "tenant-1", "branch-1", "GD-2", "Gudang Kedua", 1, "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"),
    ).toThrow();

    db.prepare(
      "INSERT INTO store_settings (tenant_id, store_name, created_at, updated_at) VALUES (?, ?, ?, ?)",
    ).run("tenant-1", "Toko Contoh", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    expect(
      (db.prepare("SELECT theme_color FROM store_settings WHERE tenant_id = ?").get("tenant-1") as { theme_color: string }).theme_color,
    ).toBe("#2563EB");
  });

  it("rejects invalid theme colors and unknown foreign keys", () => {
    db = new DatabaseSync(":memory:");
    const database = db;
    database.exec("PRAGMA foreign_keys = ON;");
    database.exec(migration);

    database.prepare(
      "INSERT INTO tenants (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
    ).run("tenant-1", "Toko Contoh", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z");

    expect(() =>
      database.prepare(
        "INSERT INTO store_settings (tenant_id, store_name, theme_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      ).run("tenant-1", "Toko Contoh", "not-a-color", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"),
    ).toThrow();

    expect(() =>
      database.prepare(
        "INSERT INTO branches (id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run("branch-x", "missing-tenant", "X", "Cabang X", "2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"),
    ).toThrow();
  });
});
