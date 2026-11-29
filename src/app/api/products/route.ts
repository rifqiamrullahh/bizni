import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, readJson } from "@/lib/utils/http";
import { productSchema } from "@/features/products/schemas";
import { saveProduct } from "@/features/products/product-service.server";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("products.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`products:${ctx.user.id}`, 60, 60_000);
  const data = productSchema.parse(await readJson(request));
  const result = await saveProduct(ctx, data);
  return NextResponse.json({ data: result }, { status: 201 });
});
