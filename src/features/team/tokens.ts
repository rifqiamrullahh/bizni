import { createHash, randomBytes } from "node:crypto";

/** 256-bit random invitation token (only its SHA-256 hash is stored). */
export function createInvitationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInvitationToken(token) };
}

/** Must match SQL: encode(digest(token, 'sha256'), 'hex') */
export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
