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

/** Downloads a file produced by a Route Handler (keeps auth cookies, shows errors). */
export async function downloadFile(url: string, fallbackName: string): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new ApiClientError(res.status, "download_failed", body?.error?.message ?? "Gagal mengunduh file");
  }
  const disposition = res.headers.get("content-disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}
