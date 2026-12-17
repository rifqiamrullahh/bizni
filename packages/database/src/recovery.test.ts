import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { getLocalRecoveryRecord, recordLocalRecoveryFailure, resetLocalCredentials } from "./recovery";

describe("offline account recovery storage", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function createDatabase() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    await setupLocalBusiness(database, {
      tenantId: "tenant-recovery", tenantName: "Toko Recovery",
      profileId: "owner-recovery", username: "pemilik", fullName: "Pemilik",
      passwordHash: "password-hash", pinHash: "pin-hash",
      recoverySecretHash: "a".repeat(64),
      roleId: "role-recovery", tenantUserId: "tenant-user-recovery",
      branchId: "branch-recovery", branchCode: "PUSAT", branchName: "Utama",
      warehouseId: "warehouse-recovery", warehouseCode: "UTAMA", warehouseName: "Gudang",
      paymentMethodIds: { cash: "cash-recovery", transfer: "transfer-recovery", qris: "qris-recovery" },
      createdAt: "2026-12-18T00:00:00.000Z",
    });
  }

  it("tracks failed attempts and rotates credentials atomically after recovery", async () => {
    await createDatabase();
    const initial = await getLocalRecoveryRecord(database!, "PEMILIK");
    expect(initial?.secretHash).toBe("a".repeat(64));
    expect(initial?.failedAttempts).toBe(0);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await recordLocalRecoveryFailure(database!, "owner-recovery", "2026-12-18T01:00:00.000Z");
    }
    const locked = await getLocalRecoveryRecord(database!, "pemilik");
    expect(locked?.failedAttempts).toBe(5);
    expect(locked?.lockedUntil).not.toBeNull();

    await resetLocalCredentials(database!, {
      userId: "owner-recovery", passwordHash: "new-password-hash",
      pinHash: "new-pin-hash", secretHash: "b".repeat(64),
      now: "2026-12-18T02:00:00.000Z",
    });
    const rotated = await getLocalRecoveryRecord(database!, "pemilik");
    expect(rotated).toMatchObject({
      pinHash: "new-pin-hash", secretHash: "b".repeat(64),
      failedAttempts: 0, lockedUntil: null,
    });
    expect(await database!.query("SELECT password_hash FROM profiles WHERE id = 'owner-recovery';"))
      .toEqual([{ password_hash: "new-password-hash" }]);
  });
});
