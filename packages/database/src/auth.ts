import type { SqliteMigrationAdapter } from "./migrations";
import { verifyLocalPassword } from "./credentials";

export interface LocalAuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  phone: string | null;
}

/** Returns null for unknown, disabled, or invalid-credential accounts. */
export async function authenticateLocalUser(
  database: SqliteMigrationAdapter,
  username: string,
  password: string,
  now = new Date().toISOString(),
): Promise<LocalAuthenticatedUser | null> {
  const normalizedUsername = username.trim();
  if (!normalizedUsername || !password || password.length > 256) return null;

  const rows = await database.query<{
    id: string;
    username: string;
    full_name: string;
    phone: string | null;
    password_hash: string;
    status: string;
  }>(
    `SELECT id, username, full_name, phone, password_hash, status
     FROM profiles WHERE username = ? COLLATE NOCASE LIMIT 1;`,
    [normalizedUsername],
  );
  const user = rows[0];
  if (!user || user.status !== "active") return null;
  if (!await verifyLocalPassword(password, user.password_hash)) return null;

  await database.query(
    "UPDATE profiles SET last_login_at = ?, updated_at = ? WHERE id = ? RETURNING id;",
    [now, now, user.id],
  );
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    phone: user.phone,
  };
}
