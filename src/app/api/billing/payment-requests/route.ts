import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, readJson } from "@/lib/utils/http";
import { createManualPaymentRequest } from "@/features/billing/payment-request.server";
import { manualPaymentRequestSchema } from "@/features/billing/schemas";

export const dynamic = "force-dynamic";

/**
 * Create a pending manual payment request. It never activates the subscription:
 * an operator must verify the transfer and extend the period server-side.
 */
export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("settings.manage");
  await rateLimit(`billing:${ctx.user.id}`, 10, 60_000);
  const input = manualPaymentRequestSchema.parse(await readJson(request));
  const result = await createManualPaymentRequest(ctx, input);
  return NextResponse.json({ data: result }, { status: result.duplicate ? 200 : 201 });
});
