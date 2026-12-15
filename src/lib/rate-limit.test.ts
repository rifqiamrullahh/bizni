import { describe, expect, it } from "vitest";
import { MemoryRateLimitStore, rateLimit, setRateLimitStore } from "./rate-limit";
import { beforeEach } from "vitest";

beforeEach(() => setRateLimitStore(new MemoryRateLimitStore()));

describe("rateLimit", () => {
  it("blocks after limit within window", async () => {
    const key = `t-${Math.random()}`;
    await rateLimit(key, 2, 10_000);
    await rateLimit(key, 2, 10_000);
    await expect(rateLimit(key, 2, 10_000)).rejects.toMatchObject({ status: 429 });
  });
});
