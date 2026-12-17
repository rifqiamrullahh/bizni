import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { applyMigrations, type MigrationResult, type SqliteMigration, type SqliteMigrationAdapter } from "./migrations";

const MIGRATIONS_DIRECTORY = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
const MIGRATION_FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export function loadSqliteMigrations(): SqliteMigration[] {
  const files = readdirSync(MIGRATIONS_DIRECTORY)
    .map((file) => {
      const match = MIGRATION_FILE.exec(file);
      return match
        ? { file, version: Number(match[1]), name: match[2] ?? "" }
        : null;
    })
    .filter((entry): entry is { file: string; version: number; name: string } => entry !== null)
    .sort((left, right) => left.version - right.version);

  return files.map(({ file, version, name }) => ({
    version,
    name,
    sql: readFileSync(new URL(`../sqlite/migrations/${file}`, import.meta.url), "utf8"),
  }));
}

export async function initializeBizniDatabase(
  database: SqliteMigrationAdapter,
  now?: () => string,
): Promise<MigrationResult> {
  return applyMigrations(database, loadSqliteMigrations(), now);
}
