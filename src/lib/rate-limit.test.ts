import { describe, expect, it } from "vitest";
import { rateLimit } from "./rate-limit";

describe("rateLimit", () => {
  it("blocks after limit within window", async () => {
    const key = `t-${Math.random()}`;
    await rateLimit(key, 2, 10_000);
    await rateLimit(key, 2, 10_000);
    await expect(rateLimit(key, 2, 10_000)).rejects.toMatchObject({ status: 429 });
  });
});
