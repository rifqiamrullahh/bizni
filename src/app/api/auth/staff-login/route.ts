import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiHandler, HttpError, readJson } from "@/lib/utils/http";
import { createStaffSession, STAFF_SESSION_COOKIE } from "@/lib/auth/staff-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  username: z.string().trim().toLowerCase().min(3).max(30),
  pin: z.string().regex(/^\d{6}$/),
});

export const POST = apiHandler(async (request: Request) => {
  const input = schema.parse(await readJson(request));
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await Promise.all([
    rateLimit(`staff-login-user:${input.username}`, 10, 15 * 60_000),
    rateLimit(`staff-login-ip:${ip}`, 30, 15 * 60_000),
  ]);

  const admin = createSupabaseAdminClient();
  const { data: rows, error: verifyError } = await admin.rpc("verify_staff_login", {
    p_username: input.username,
    p_pin: input.pin,
  });
  const verified = rows?.[0];
  const authUserId = verified?.auth_user_id;
  if (verifyError || !authUserId || !verified?.tenant_user_id) {
    throw new HttpError(401, "invalid_credentials", "Username atau PIN salah.");
  }

  const { data: authData, error: userError } = await admin.auth.admin.getUserById(authUserId);
  const email = authData.user?.email;
  if (userError || !email) throw new HttpError(401, "invalid_credentials", "Akun karyawan tidak tersedia.");

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = linkData.properties?.hashed_token;
  if (linkError || !tokenHash) throw new HttpError(500, "staff_session_failed", "Gagal membuat sesi karyawan.");

  const supabase = await createSupabaseServerClient();
  const { error: sessionError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (sessionError) throw new HttpError(500, "staff_session_failed", "Gagal memulai sesi karyawan.");

  await admin.from("staff_accounts")
    .update({ last_login_at: new Date().toISOString() })
    .eq("tenant_user_id", verified.tenant_user_id);
  const staffSession = createStaffSession(authUserId);
  (await cookies()).set(STAFF_SESSION_COOKIE, staffSession.value, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/", maxAge: staffSession.maxAge,
  });
  return NextResponse.json({ data: { ok: true } });
});
