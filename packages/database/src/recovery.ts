import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalRecoveryRecord {
  userId: string;
  username: string;
  pinHash: string | null;
  secretHash: string;
  failedAttempts: number;
  lockedUntil: string | null;
}

export async function getLocalRecoveryRecord(
  database: SqliteMigrationAdapter,
  username: string,
): Promise<LocalRecoveryRecord | null> {
  const rows = await database.query<{
    user_id: string; username: string; pin_hash: string | null; secret_hash: string;
    failed_attempts: number; locked_until: string | null;
  }>(
    `SELECT p.id AS user_id, p.username, p.pin_hash, r.secret_hash,
            r.failed_attempts, r.locked_until
     FROM profiles p JOIN account_recovery r ON r.user_id = p.id
     WHERE p.username = ? COLLATE NOCASE AND p.status = 'active' LIMIT 1;`,
    [username.trim()],
  );
  const row = rows[0];
  return row ? {
    userId: row.user_id, username: row.username, pinHash: row.pin_hash,
    secretHash: row.secret_hash, failedAttempts: Number(row.failed_attempts),
    lockedUntil: row.locked_until,
  } : null;
}

export async function recordLocalRecoveryFailure(
  database: SqliteMigrationAdapter,
  userId: string,
  now: string,
): Promise<void> {
  const lockUntil = new Date(Date.parse(now) + 15 * 60 * 1000).toISOString();
  await database.query(
    `UPDATE account_recovery
     SET failed_attempts = MIN(failed_attempts + 1, 20),
         locked_until = CASE WHEN failed_attempts + 1 >= 5
           THEN ? ELSE locked_until END,
         updated_at = ?
     WHERE user_id = ? RETURNING user_id;`,
    [lockUntil, now, userId],
  );
}

export async function resetLocalCredentials(
  database: SqliteMigrationAdapter,
  input: { userId: string; passwordHash: string; pinHash: string; secretHash: string; now: string },
): Promise<void> {
  await database.transaction(async () => {
    const updated = await database.query<{ id: string }>(
      `UPDATE profiles SET password_hash = ?, pin_hash = ?, updated_at = ?
       WHERE id = ? AND status = 'active' RETURNING id;`,
      [input.passwordHash, input.pinHash, input.now, input.userId],
    );
    if (!updated[0]) throw new Error("Akun tidak ditemukan atau tidak aktif.");
    const recovery = await database.query<{ user_id: string }>(
      `UPDATE account_recovery
       SET secret_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
       WHERE user_id = ? RETURNING user_id;`,
      [input.secretHash, input.now, input.userId],
    );
    if (!recovery[0]) throw new Error("Data pemulihan akun tidak ditemukan.");
  });
}
