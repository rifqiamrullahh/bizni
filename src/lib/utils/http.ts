import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

interface PostgrestLikeError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

function isPostgrestError(error: unknown): error is PostgrestLikeError {
  return typeof error === "object" && error !== null && "message" in error && "code" in error;
}

/** Maps database SQLSTATEs raised by our RPCs to HTTP semantics. */
export function mapDatabaseError(error: PostgrestLikeError): HttpError {
  switch (error.code) {
    case "42501":
      return new HttpError(403, "forbidden", error.message);
    case "28000":
      return new HttpError(401, "unauthenticated", error.message);
    case "23505":
      return new HttpError(409, "conflict", "Data sudah ada (duplikat)");
    case "23503":
      return new HttpError(400, "invalid_reference", "Referensi data tidak valid");
    case "23514":
      return new HttpError(400, "constraint_violation", "Data tidak memenuhi aturan validasi");
    case "P0002":
      return new HttpError(409, "insufficient_stock", error.message);
    case "P0003":
      return new HttpError(402, "plan_limit", error.message);
    case "P0004":
      return new HttpError(402, "subscription_inactive", error.message);
    case "P0005":
      return new HttpError(409, "price_changed", error.message);
    case "22023":
    case "P0001":
      return new HttpError(400, "invalid_request", error.message);
    default:
      return new HttpError(500, "database_error", "Terjadi kesalahan pada database");
  }
}

export function toErrorResponse(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: { code: error.code, message: error.message, details: error.details } }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "validation_error", message: (() => { const issue = error.issues[0]; const field = issue?.path.length ? issue.path.join(".") : "Form"; return `${field}: ${issue?.message ?? "Data tidak valid"}`; })(), details: error.issues } },
      { status: 422 },
    );
  }
  if (isPostgrestError(error)) {
    const mapped = mapDatabaseError(error);
    if (mapped.status >= 500) console.error("[db]", error);
    return toErrorResponse(mapped);
  }
  console.error("[api] unexpected error", error);
  return NextResponse.json({ error: { code: "internal_error", message: "Terjadi kesalahan, coba lagi" } }, { status: 500 });
}

/** Wraps a route handler with uniform error handling. */
export function apiHandler<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

export async function readJson(request: Request, maxBytes = 512 * 1024): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\\d+$/.test(contentLength)) throw new HttpError(400, "invalid_content_length", "Ukuran request tidak valid");
    if (Number(contentLength) > maxBytes) throw new HttpError(413, "payload_too_large", "Data terlalu besar");
  }

  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new HttpError(413, "payload_too_large", "Data terlalu besar");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, "invalid_json", "Format JSON tidak valid");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, "invalid_json", "Format JSON tidak valid");
  }
}
