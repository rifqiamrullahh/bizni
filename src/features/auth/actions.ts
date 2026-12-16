"use server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createOwnerOperationalIdentity } from "@/lib/auth/owner-operational-account";

const schema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, "Username 3–30 karakter dan tanpa spasi."),
  pin: z.string().regex(/^\d{6}$/, "PIN harus tepat 6 angka."),
});

export async function activateOwnerLoginAction(input: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await getCurrentUser();
  if (!user?.email_confirmed_at) return { error: "Silakan login dengan email Owner yang sudah diverifikasi." };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("activate_owner_login", {
    p_username: parsed.data.username,
    p_pin: parsed.data.pin,
  });
  if (error) return { error: error.code === "23505" ? "Username sudah dipakai atau akun Owner sudah aktif." : error.message };
  const admin = createSupabaseAdminClient();
  const { data: account, error: accountError } = await admin
    .from("staff_accounts")
    .select("tenant_id, tenant_user_id")
    .eq("username", parsed.data.username)
    .maybeSingle();
  if (accountError || !account) return { error: "Akun operasional Owner belum ditemukan. Silakan coba lagi." };
  try {
    await createOwnerOperationalIdentity({ ownerAuthUserId: user.id, tenantId: account.tenant_id, tenantUserId: account.tenant_user_id });
  } catch (moveError) {
    await admin.from("tenant_users").update({ status: "disabled" }).eq("id", account.tenant_user_id).eq("tenant_id", account.tenant_id);
    return { error: moveError instanceof Error ? moveError.message : "Gagal memisahkan akun email dan akun operasional." };
  }
  await supabase.auth.signOut();
  return { ok: true };
}
