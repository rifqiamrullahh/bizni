import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against a REAL Supabase project (local `supabase start` or a
 * staging project) with the app running. Required env:
 *   E2E_BASE_URL          (default http://localhost:3000)
 *   E2E_OWNER_EMAIL / E2E_OWNER_PASSWORD  — a verified user that already completed onboarding
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["Galaxy Tab S4"] } },
  ],
});
