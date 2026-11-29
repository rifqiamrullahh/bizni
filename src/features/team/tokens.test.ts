import { describe, expect, it } from "vitest";
import { createInvitationToken, hashInvitationToken } from "./tokens";

describe("invitation tokens", () => {
  it("hash matches PostgreSQL digest(token,'sha256') hex", () => {
    // select encode(digest('secret-token','sha256'),'hex')
    expect(hashInvitationToken("secret-token")).toBe("930bbdc51b6aed5c2a5678fd6e28dee7a05e8a4b643cfc0b4427c3efb86c0d94");
  });
  it("creates unique url-safe tokens", () => {
    const a = createInvitationToken();
    const b = createInvitationToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toBe(hashInvitationToken(a.token));
  });
});
