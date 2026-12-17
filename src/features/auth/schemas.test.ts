import { describe, expect, it } from "vitest";
import { onboardingSchema, registerSchema, safeNextPath, slugify } from "./schemas";

describe("auth schemas", () => {
  it("requires matching strong passwords", () => {
    expect(registerSchema.safeParse({ fullName: "Rina", email: "a@b.id", username: "rina", pin: "123456", password: "abcdefgh1", confirmPassword: "abcdefgh1" }).success).toBe(true);
    expect(registerSchema.safeParse({ fullName: "Rina", email: "a@b.id", username: "rina", pin: "123456", password: "abcdefgh", confirmPassword: "abcdefgh" }).success).toBe(false);
    expect(registerSchema.safeParse({ fullName: "Rina", email: "a@b.id", username: "rina", pin: "123456", password: "abcdefgh1", confirmPassword: "x" }).success).toBe(false);
  });
  it("slugifies business names", () => {
    expect(slugify("Toko Batik Sekar Ayu!")).toBe("toko-batik-sekar-ayu");
  });
  it("validates onboarding slug", () => {
    const base = { name: "Toko", businessType: "batik", branchName: "Pusat" };
    expect(onboardingSchema.safeParse({ ...base, slug: "toko-a" }).success).toBe(true);
    expect(onboardingSchema.safeParse({ ...base, slug: "-bad" }).success).toBe(false);
  });
  it("prevents open redirects", () => {
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("/pos")).toBe("/pos");
  });
});
