import { describe, expect, it } from "vitest";
import { HttpError, readJson } from "./http";

describe("readJson byte limits", () => {
  it("parses valid JSON when the request has no content-length header", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
      headers: { "content-type": "application/json" },
    });
    expect(request.headers.get("content-length")).toBeNull();
    await expect(readJson(request, 32)).resolves.toEqual({ ok: true });
  });

  it("rejects oversized streams even without content-length", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      body: JSON.stringify({ message: "this body is over the limit" }),
    });
    await expect(readJson(request, 8)).rejects.toMatchObject<HttpError>({
      status: 413,
      code: "payload_too_large",
    });
  });

  it("measures UTF-8 bytes rather than JavaScript string length", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      body: JSON.stringify({ value: "éé" }),
    });
    await expect(readJson(request, 10)).rejects.toMatchObject<HttpError>({
      status: 413,
      code: "payload_too_large",
    });
  });

  it("rejects a declared length above the configured maximum before reading", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      body: "{}",
      headers: { "content-length": "999" },
    });
    await expect(readJson(request, 10)).rejects.toMatchObject<HttpError>({
      status: 413,
      code: "payload_too_large",
    });
  });
});
