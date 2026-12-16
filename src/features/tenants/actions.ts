"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createOwnerOperationalIdentity } from "@/lib/auth/owner-operational-account";
import { BRANCH_COOKIE, TENANT_COOKIE, getCurrentUser, requireApiContext } from "@/lib/auth/context";
import { onboardingSchema, type OnboardingInput } from "@/features/auth/schemas";

const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 };

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export async function createTenantAction(input: OnboardingInput): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sesi berakhir, silakan login kembali" };
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Data tidak valid" };
  const v = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: tenantId, error } = await supabase.rpc("create_tenant", {
    p_name: v.name,
    p_slug: v.slug,
    p_business_type: v.businessType,
    p_branch_name: v.branchName,
    p_phone: v.phone || undefined,
    p_address: v.address || undefined,
  });
  if (error || !tenantId) {
    return { ok: false, error: error?.code === "23505" ? "Alamat toko sudah dipakai, pilih yang lain" : (error?.message ?? "Gagal membuat toko") };
  }
  const admin = createSupabaseAdminClient();
  const { data: ownerMembership, error: membershipError } = await admin
    .from("tenant_users")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (membershipError || !ownerMembership) return { ok: false, error: "Toko dibuat, tetapi akun Owner belum berhasil disiapkan. Silakan hubungi dukungan." };
  try {
    await createOwnerOperationalIdentity({ ownerAuthUserId: user.id, tenantId, tenantUserId: ownerMembership.id });
  } catch (error) {
    await admin.from("tenant_users").update({ status: "disabled" }).eq("id", ownerMembership.id).eq("tenant_id", tenantId);
    return { ok: false, error: error instanceof Error ? error.message : "Gagal menyiapkan akun Owner." };
  }
  const store = await cookies();
  store.set(TENANT_COOKIE, tenantId, cookieOptions);
  store.delete(BRANCH_COOKIE);
  await supabase.auth.signOut();
  return { ok: true };
}

export async function switchTenantAction(tenantId: string): Promise<void> {
  const id = z.uuid().parse(tenantId);
  await requireApiContext(undefined, id); // verifies membership
  const store = await cookies();
  store.set(TENANT_COOKIE, id, cookieOptions);
  store.delete(BRANCH_COOKIE);
  redirect("/dashboard");
}

export async function switchBranchAction(branchId: string): Promise<void> {
  const id = z.uuid().parse(branchId);
  const ctx = await requireApiContext();
  if (!ctx.branches.some((b) => b.id === id)) throw new Error("Tidak memiliki akses ke cabang ini");
  (await cookies()).set(BRANCH_COOKIE, id, cookieOptions);
}

export async function acceptInvitationAction(token: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Silakan login terlebih dahulu" };
  const parsed = z.string().min(20).max(200).safeParse(token);
  if (!parsed.success) return { ok: false, error: "Tautan undangan tidak valid" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: parsed.data });
  if (error || !data) return { ok: false, error: error?.message ?? "Undangan tidak valid" };
  (await cookies()).set(TENANT_COOKIE, data, cookieOptions);
  return { ok: true };
}
