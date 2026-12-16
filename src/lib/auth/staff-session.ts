import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const STAFF_SESSION_COOKIE = "bizni_staff_session";
const SESSION_SECONDS = 60 * 60 * 12;

function secret(): string {
  const value = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for staff sessions");
  return value;
}

export function createStaffSession(userId: string): { value: string; maxAge: number } {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = Buffer.from(`${userId}:${expiresAt}`).toString("base64url");
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return { value: `${payload}.${signature}`, maxAge: SESSION_SECONDS };
}

export function verifyStaffSession(value: string | undefined, userId: string): boolean {
  if (!value) return false;
  try {
    const [payload, signature] = value.split(".");
    if (!payload || !signature) return false;
    const expected = createHmac("sha256", secret()).update(payload).digest();
    const actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const decoded = Buffer.from(payload, "base64url").toString("utf8");
    const separator = decoded.lastIndexOf(":");
    if (separator < 1 || decoded.slice(0, separator) !== userId) return false;
    const expiresAt = Number(decoded.slice(separator + 1));
    return Number.isSafeInteger(expiresAt) && expiresAt > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
