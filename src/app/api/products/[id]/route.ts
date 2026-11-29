import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, readJson } from "@/lib/utils/http";
import { productSchema } from "@/features/products/schemas";
import { deleteProduct, saveProduct } from "@/features/products/product-service.server";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export const PUT = apiHandler(async (request: Request, { params }: Params) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("products.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`products:${ctx.user.id}`, 60, 60_000);
  const data = productSchema.parse(await readJson(request));
  const result = await saveProduct(ctx, data, id);
  return NextResponse.json({ data: result });
});

export const DELETE = apiHandler(async (request: Request, { params }: Params) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("products.manage", request.headers.get("x-tenant-id"));
  await deleteProduct(ctx, id);
  return NextResponse.json({ data: { id } });
});
