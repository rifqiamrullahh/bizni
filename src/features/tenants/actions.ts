"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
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



const branchInputSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, "Kode cabang 2-8 karakter, huruf/angka"),
  name: z.string().trim().min(2, "Nama cabang minimal 2 karakter").max(100),
  address: z.string().trim().max(300).nullable().transform((v) => v || null),
  phone: z.string().trim().max(30).nullable().transform((v) => v || null),
});

export interface BranchActionResult { ok: boolean; error?: string }

export async function createBranchAction(input: z.input<typeof branchInputSchema>): Promise<BranchActionResult> {
  try {
    const ctx = await requireApiContext("branches.manage");
    const v = branchInputSchema.parse(input);
    const admin = createSupabaseAdminClient();
    const { data: branch, error } = await admin.from("branches").insert({
      tenant_id: ctx.tenantId, code: v.code, name: v.name, address: v.address, phone: v.phone,
    }).select("id").single();
    if (error || !branch) throw new Error(error?.code === "23505" ? "Kode cabang sudah digunakan" : error?.message ?? "Gagal membuat cabang");
    const { error: warehouseError } = await admin.from("warehouses").insert({
      tenant_id: ctx.tenantId, branch_id: branch.id, code: `GD-${v.code}`, name: `Gudang ${v.name}`, is_default: false,
    });
    if (warehouseError) {
      await admin.from("branches").delete().eq("tenant_id", ctx.tenantId).eq("id", branch.id);
      throw new Error(warehouseError.code === "23505" ? "Kode gudang bentrok. Gunakan kode cabang lain." : warehouseError.message);
    }
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Gagal membuat cabang" };
  }
}

export async function updateBranchAction(id: string, input: z.input<typeof branchInputSchema>): Promise<BranchActionResult> {
  try {
    const ctx = await requireApiContext("branches.manage");
    const branchId = z.uuid().parse(id);
    const v = branchInputSchema.parse(input);
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("branches").update({
      code: v.code, name: v.name, address: v.address, phone: v.phone,
    }).eq("tenant_id", ctx.tenantId).eq("id", branchId);
    if (error) throw new Error(error.code === "23505" ? "Kode cabang sudah digunakan" : error.message);
    const { error: warehouseError } = await admin.from("warehouses").update({ name: `Gudang ${v.name}` }).eq("tenant_id", ctx.tenantId).eq("branch_id", branchId);
    if (warehouseError) throw new Error(warehouseError.message);
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Gagal memperbarui cabang" };
  }
}

export async function setBranchActiveAction(id: string, active: boolean): Promise<BranchActionResult> {
  try {
    const ctx = await requireApiContext("branches.manage");
    const branchId = z.uuid().parse(id);
    const admin = createSupabaseAdminClient();
    if (!active) {
      const { count, error: countError } = await admin.from("branches").select("id", { count: "exact", head: true }).eq("tenant_id", ctx.tenantId).eq("status", "active");
      if (countError) throw new Error(countError.message);
      if ((count ?? 0) <= 1) throw new Error("Minimal harus ada satu cabang aktif.");
    }
    const { error } = await admin.from("branches").update({ status: active ? "active" : "inactive" }).eq("tenant_id", ctx.tenantId).eq("id", branchId);
    if (error) throw new Error(error.message);
    if (!active && ctx.activeBranchId === branchId) (await cookies()).delete(BRANCH_COOKIE);
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Gagal mengubah status cabang" };
  }
}
