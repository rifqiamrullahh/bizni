import { describe, expect, it } from "vitest";
import { hashLocalPassword, verifyLocalPassword, hashLocalPin, verifyLocalPin } from "./credentials";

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
  it("hashes six-digit recovery PINs with a unique salt and verifies them", async () => {
    const first = await hashLocalPin("024681");
    const second = await hashLocalPin("024681");
    expect(first).not.toBe(second);
    expect(first.startsWith("pbkdf2-sha256-pin$310000$")).toBe(true);
    expect(await verifyLocalPin("024681", first)).toBe(true);
    expect(await verifyLocalPin("024680", first)).toBe(false);
    expect(await verifyLocalPin("24681", first)).toBe(false);
    await expect(hashLocalPin("12345")).rejects.toThrow(/6 digit/);
  });

});
