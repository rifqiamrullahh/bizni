import { describe, expect, it } from "vitest";
import { hashLocalPassword, verifyLocalPassword } from "./credentials";

describe("local password credentials", () => {
  it("hashes with a unique salt and verifies the original password", async () => {
    const first = await hashLocalPassword("KataSandi-Aman-123");
    const second = await hashLocalPassword("KataSandi-Aman-123");
    expect(first).not.toBe(second);
    expect(first.startsWith("pbkdf2-sha256$310000$")).toBe(true);
    expect(await verifyLocalPassword("KataSandi-Aman-123", first)).toBe(true);
    expect(await verifyLocalPassword("password-salah", first)).toBe(false);
  });

  it("rejects weak passwords and malformed hashes", async () => {
    await expect(hashLocalPassword("1234567")).rejects.toThrow(/8–256/);
    expect(await verifyLocalPassword("anything", "not-a-hash")).toBe(false);
    expect(await verifyLocalPassword("", "pbkdf2-sha256$310000$aa$bb")).toBe(false);
  });
});
