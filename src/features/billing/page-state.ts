/**
 * Pure decisions for the Langganan page. Kept outside the server component so
 * the "error is not an empty state" rule can be unit-tested.
 */

export interface QueryErrorLike {
  message?: string | null;
}

/**
 * Returns the first real query error, or null when every query succeeded.
 * The page must render an error state when this is non-null; it must not fall
 * through to "Belum ada paket" / "Data langganan belum tersedia".
 */
export function firstQueryError(errors: ReadonlyArray<QueryErrorLike | null | undefined>): string | null {
  for (const error of errors) {
    if (error) return error.message?.trim() || "Kesalahan tidak diketahui";
  }
  return null;
}

/** True only when `raw_payload.applied_at` exists (period extension written). */
export function appliedFromRaw(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const appliedAt = (value as { applied_at?: unknown }).applied_at;
  return typeof appliedAt === "string" && appliedAt.length > 0;
}
