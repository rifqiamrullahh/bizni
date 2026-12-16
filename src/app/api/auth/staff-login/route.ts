import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiHandler, HttpError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  tenantSlug: z.string().trim().toLowerCase().min(2).max(50),
  username: z.string().trim().toLowerCase().min(3).max(30),
  pin: z.string().regex(/^\d{6}$/),
});

export const POST = apiHandler(async (request: Request) => {
  const input = schema.parse(await readJson(request));
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await Promise.all([
    rateLimit(`staff-login-user:${input.tenantSlug}:${input.username}`, 10, 15 * 60_000),
    rateLimit(`staff-login-ip:${ip}`, 30, 15 * 60_000),
  ]);

  const admin = createSupabaseAdminClient();
  const { data: rows, error: verifyError } = await admin.rpc("verify_staff_login", {
    p_tenant_slug: input.tenantSlug,
    p_username: input.username,
    p_pin: input.pin,
  });
  const authUserId = rows?.[0]?.auth_user_id;
  if (verifyError || !authUserId) throw new HttpError(401, "invalid_credentials", "Nama usaha, username, atau PIN salah.");

  const { data: authData, error: userError } = await admin.auth.admin.getUserById(authUserId);
  const email = authData.user?.email;
  if (userError || !email) throw new HttpError(401, "invalid_credentials", "Akun karyawan tidak tersedia.");

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = linkData.properties?.hashed_token;
  if (linkError || !tokenHash) throw new HttpError(500, "staff_session_failed", "Gagal membuat sesi karyawan.");

  const supabase = await createSupabaseServerClient();
  const { error: sessionError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (sessionError) throw new HttpError(500, "staff_session_failed", "Gagal memulai sesi karyawan.");

  const { data: tenant } = await admin.from("tenants").select("id").eq("slug", input.tenantSlug).maybeSingle();
  if (tenant) {
    const { data: membership } = await admin.from("tenant_users").select("id").eq("tenant_id", tenant.id).eq("user_id", authUserId).maybeSingle();
    if (membership) {
      await admin.from("staff_accounts").update({ last_login_at: new Date().toISOString() }).eq("tenant_user_id", membership.id);
    }
  }
  return NextResponse.json({ data: { ok: true } });
});
