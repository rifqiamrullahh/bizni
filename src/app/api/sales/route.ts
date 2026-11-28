import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError, readJson } from "@/lib/utils/http";
import { checkoutRequestSchema } from "@/features/sales/schemas";
import { processCheckout } from "@/features/sales/checkout.server";

export const dynamic = "force-dynamic";

/** Commit a sale (online checkout or offline outbox replay). Idempotent on clientTxId. */
export const POST = apiHandler(async (request: Request) => {
  const tenantHeader = request.headers.get("x-tenant-id");
  const ctx = await requireApiContext("sales.create", tenantHeader);
  await rateLimit(`sales:${ctx.user.id}`, 120, 60_000);

  const body = checkoutRequestSchema.parse(await readJson(request));
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey && idempotencyKey !== body.clientTxId) {
    throw new HttpError(400, "idempotency_mismatch", "Idempotency-Key harus sama dengan clientTxId");
  }
  const result = await processCheckout(ctx, body);
  return NextResponse.json({ data: result }, { status: result.duplicate ? 200 : 201 });
});
