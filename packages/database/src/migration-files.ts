import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SqliteMigration } from "./migrations";

const FILE_PATTERN = /^(\d{4})_([a-z0-9_]+)\.sql$/;

/** Reads the packaged, immutable SQL migration files in numeric order. */
export async function readSqliteMigrations(directory: string): Promise<SqliteMigration[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && FILE_PATTERN.test(entry.name))
    .map((entry) => {
      const match = FILE_PATTERN.exec(entry.name);
      if (!match) throw new Error(`Nama file migrasi tidak valid: ${entry.name}`);
      return { file: entry.name, version: Number(match[1]), name: match[2]! };
    })
    .sort((a, b) => a.version - b.version);

  return Promise.all(files.map(async ({ file, version, name }) => ({
    version,
    name,
    sql: await readFile(join(directory, file), "utf8"),
  })));
}
