export type SqliteValue = string | number | null | Uint8Array;

export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export interface SqliteMigrationAdapter {
  exec(sql: string): Promise<void>;
  query<T extends Record<string, unknown>>(
    sql: string,
    parameters?: readonly SqliteValue[],
  ): Promise<T[]>;
  transaction<T>(work: () => Promise<T>): Promise<T>;
}

export interface MigrationResult {
  currentVersion: number;
  applied: number[];
}

interface MigrationRow extends Record<string, unknown> {
  version: number;
  name: string;
}

interface ForeignKeyPragmaRow extends Record<string, unknown> {
  foreign_keys: number;
}

interface TableRow extends Record<string, unknown> {
  name: string;
}

interface IntegrityRow extends Record<string, unknown> {
  integrity_check: string;
}

function assertMigrationList(migrations: readonly SqliteMigration[]): void {
  const versions = new Set<number>();
  let expected = 1;

  for (const migration of migrations) {
    if (!Number.isSafeInteger(migration.version) || migration.version < 1) {
      throw new Error("Nomor migrasi harus bilangan bulat positif.");
    }
    if (versions.has(migration.version)) {
      throw new Error(`Versi migrasi duplikat: ${migration.version}.`);
    }
    if (migration.version !== expected) {
      throw new Error(`Urutan migrasi tidak berurutan; versi ${expected} diperlukan.`);
    }
    if (!migration.name.trim() || !migration.sql.trim()) {
      throw new Error(`Migrasi ${migration.version} memiliki nama atau SQL kosong.`);
    }
    versions.add(migration.version);
    expected += 1;
  }
}

export async function applyMigrations(
  database: SqliteMigrationAdapter,
  migrations: readonly SqliteMigration[],
  now: () => string = () => new Date().toISOString(),
): Promise<MigrationResult> {
  assertMigrationList(migrations);

  await database.exec("PRAGMA foreign_keys = ON;");
  const pragma = await database.query<ForeignKeyPragmaRow>("PRAGMA foreign_keys;");
  if (Number(pragma[0]?.foreign_keys) !== 1) {
    throw new Error("SQLite foreign key enforcement tidak aktif.");
  }

  const tables = await database.query<TableRow>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations';",
  );
  let currentVersion = 0;

  if (tables.length > 0) {
    const rows = await database.query<MigrationRow>(
      "SELECT version, name FROM schema_migrations ORDER BY version ASC;",
    );
    const databaseVersion = Math.max(0, ...rows.map((row) => Number(row.version)));
    const latestVersion = migrations.at(-1)?.version ?? 0;
    if (databaseVersion > latestVersion) {
      throw new Error(
        `Database memakai skema versi ${databaseVersion}, lebih baru daripada aplikasi (${latestVersion}).`,
      );
    }
    rows.forEach((row, index) => {
      const expectedVersion = index + 1;
      if (Number(row.version) !== expectedVersion) {
        throw new Error("Riwayat migrasi rusak atau memiliki celah versi.");
      }
      const definition = migrations[expectedVersion - 1];
      if (!definition || definition.name !== row.name) {
        throw new Error(`Riwayat migrasi tidak cocok pada versi ${expectedVersion}.`);
      }
      currentVersion = expectedVersion;
    });
  }

  const applied: number[] = [];
  for (const migration of migrations) {
    if (migration.version <= currentVersion) continue;

    await database.transaction(async () => {
      await database.exec(migration.sql);
      await database.exec(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (" +
          `${migration.version}, '${migration.name.replaceAll("'", "''")}', '${now().replaceAll("'", "''")}'` +
          ");",
      );
    });
    applied.push(migration.version);
    currentVersion = migration.version;
  }

  const integrity = await database.query<IntegrityRow>("PRAGMA integrity_check;");
  if (integrity.length !== 1 || integrity[0]?.integrity_check !== "ok") {
    throw new Error("Pemeriksaan integritas SQLite gagal.");
  }

  const foreignKeyViolations = await database.query<Record<string, unknown>>(
    "PRAGMA foreign_key_check;",
  );
  if (foreignKeyViolations.length > 0) {
    throw new Error("Pemeriksaan foreign key SQLite menemukan data yang tidak konsisten.");
  }

  return { currentVersion, applied };
}
