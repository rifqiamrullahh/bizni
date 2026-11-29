"use client";
/** Typed fetch wrapper for our Route Handlers ({ data } | { error }). */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiFetch<T>(input: string, init: RequestInit & { json?: unknown; tenantId?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  if (init.tenantId) headers.set("X-Tenant-Id", init.tenantId);
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiClientError(0, "network_error", "Tidak dapat terhubung ke server. Periksa koneksi internet.");
  }
  const body = (await response.json().catch(() => null)) as { data?: T; error?: { code: string; message: string; details?: unknown } } | null;
  if (!response.ok || !body || body.error) {
    throw new ApiClientError(response.status, body?.error?.code ?? "http_error", body?.error?.message ?? `Permintaan gagal (${response.status})`, body?.error?.details);
  }
  return body.data as T;
}
