import { copyFile, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

export interface RestoreDatabaseOptions {
  validate(path: string): Promise<unknown>;
  closeDatabase(): void | Promise<void>;
  reopenDatabase(): Promise<void>;
}

/**
 * Replace a local SQLite database only after the backup has been copied and
 * validated. Keep the original file until the replacement has reopened.
 */
export async function restoreDatabaseFile(
  source: string,
  target: string,
  options: RestoreDatabaseOptions,
): Promise<void> {
  const resolvedSource = resolve(source);
  const resolvedTarget = resolve(target);
  if (resolvedSource === resolvedTarget) {
    throw new Error("Pilih file backup, bukan database yang sedang digunakan.");
  }

  await options.validate(resolvedSource);
  const temporary = resolvedTarget + "." + randomUUID() + ".restore";
  const rollback = resolvedTarget + "." + randomUUID() + ".rollback";
  let closeAttempted = false;
  let movedOriginal = false;
  let installedReplacement = false;

  try {
    await copyFile(resolvedSource, temporary);
    await options.validate(temporary);

    await options.closeDatabase();
    closeAttempted = true;

    await rename(resolvedTarget, rollback);
    movedOriginal = true;
    await rename(temporary, resolvedTarget);
    installedReplacement = true;

    await options.reopenDatabase();
    await rm(rollback, { force: true }).catch(() => undefined);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    try {
      if (installedReplacement) await rm(resolvedTarget, { force: true });
      if (movedOriginal) await rename(rollback, resolvedTarget);
      if (closeAttempted) await options.reopenDatabase();
    } catch (recoveryError) {
      throw new AggregateError(
        [error, recoveryError],
        "Pemulihan database gagal dan pemulihan otomatis database asli juga gagal.",
      );
    }
    throw error;
  }
}
