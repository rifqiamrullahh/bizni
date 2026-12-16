import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Moves a tenant membership off the email-only account and onto a dedicated
 * synthetic Auth identity. This prevents an email/password session from
 * inheriting operational tenant permissions or RLS access.
 */
export async function createOwnerOperationalIdentity(args: {
  ownerAuthUserId: string;
  tenantId: string;
  tenantUserId: string;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data: membership, error: membershipError } = await admin
    .from("tenant_users")
    .select("id, user_id")
    .eq("id", args.tenantUserId)
    .eq("tenant_id", args.tenantId)
    .maybeSingle();

  if (membershipError || !membership || membership.user_id !== args.ownerAuthUserId) {
    throw new Error("Keanggotaan Owner tidak ditemukan atau tidak valid.");
  }

  const email = `owner.${randomUUID()}@staff.bizni.invalid`;
  const password = randomBytes(48).toString("base64url");
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Owner Bizni" },
    app_metadata: { bizni_operational_account: true },
  });
  if (createError || !created.user) {
    throw new Error("Gagal menyiapkan akun operasional Owner. Silakan coba lagi.");
  }

  const { error: moveError } = await admin
    .from("tenant_users")
    .update({ user_id: created.user.id })
    .eq("id", args.tenantUserId)
    .eq("tenant_id", args.tenantId)
    .eq("user_id", args.ownerAuthUserId);

  if (moveError) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new Error("Gagal memisahkan akun email dan akun operasional Owner.");
  }

  await admin.from("staff_accounts")
    .update({ created_by: created.user.id })
    .eq("tenant_user_id", args.tenantUserId)
    .eq("tenant_id", args.tenantId);
}
