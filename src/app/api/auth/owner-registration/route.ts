import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError, readJson } from "@/lib/utils/http";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  userId: z.uuid(),
  email: z.email().trim().toLowerCase(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/),
  pin: z.string().regex(/^\d{6}$/),
});

export const POST = apiHandler(async (request: Request) => {
  const input = schema.parse(await readJson(request));
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await rateLimit(`owner-registration:${ip}`, 10, 60 * 60_000);
  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("reserve_owner_credentials", {
    p_auth_user_id: input.userId,
    p_email: input.email,
    p_username: input.username,
    p_pin: input.pin,
  });
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "owner_username_taken", "Username sudah digunakan. Pilih username lain.");
    if (error.code === "42501") throw new HttpError(400, "invalid_signup", "Pendaftaran tidak valid atau sudah kedaluwarsa.");
    throw new HttpError(400, "owner_registration_failed", error.message);
  }
  return NextResponse.json({ data: { reserved: true } }, { status: 201 });
});
