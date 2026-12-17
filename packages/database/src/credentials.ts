const ITERATIONS = 310_000;
const KEY_LENGTH_BITS = 256;
const SALT_LENGTH_BYTES = 16;
const FORMAT = "pbkdf2-sha256";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  // Copy to an ArrayBuffer-backed view for strict TypeScript BufferSource types.
  const saltBuffer = new Uint8Array(salt).buffer;
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations },
    material,
    KEY_LENGTH_BITS,
  );
  return new Uint8Array(bits);
}

/** Hash a local password with PBKDF2-SHA-256; usable in browser and Node runtimes. */
export async function hashLocalPassword(password: string): Promise<string> {
  if (password.length < 8 || password.length > 256) {
    throw new Error("Kata sandi harus terdiri dari 8–256 karakter.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const digest = await derive(password, salt, ITERATIONS);
  return `${FORMAT}$${ITERATIONS}$${toHex(salt)}$${toHex(digest)}`;
}

/** Verify a password hash without exposing the stored digest to callers. */
export async function verifyLocalPassword(password: string, encoded: string): Promise<boolean> {
  if (password.length === 0 || password.length > 256) return false;
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== FORMAT) return false;
  const iterations = Number(parts[1]);
  const salt = fromHex(parts[2] ?? "");
  const expected = fromHex(parts[3] ?? "");
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 ||
      !salt || salt.length !== SALT_LENGTH_BYTES || !expected || expected.length !== KEY_LENGTH_BITS / 8) {
    return false;
  }
  const actual = await derive(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= actual[index]! ^ expected[index]!;
  }
  return difference === 0;
}

/** Hash a six-digit local recovery PIN with the same deliberately expensive KDF. */
export async function hashLocalPin(pin: string): Promise<string> {
  if (!/^\\d{6}$/.test(pin)) throw new Error("PIN pemulihan harus tepat 6 digit.");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const digest = await derive(pin, salt, ITERATIONS);
  return `pbkdf2-sha256-pin$${ITERATIONS}$${toHex(salt)}$${toHex(digest)}`;
}

/** Verify a recovery PIN in constant time. */
export async function verifyLocalPin(pin: string, encoded: string): Promise<boolean> {
  if (!/^\\d{6}$/.test(pin)) return false;
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256-pin") return false;
  const iterations = Number(parts[1]);
  const salt = fromHex(parts[2] ?? "");
  const expected = fromHex(parts[3] ?? "");
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 ||
      !salt || salt.length !== SALT_LENGTH_BYTES || !expected || expected.length !== KEY_LENGTH_BITS / 8) return false;
  const actual = await derive(pin, salt, iterations);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) difference |= actual[index]! ^ expected[index]!;
  return difference === 0;
}
