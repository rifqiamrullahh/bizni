import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/),
  pin: z.string().regex(/^\d{6}$/),
  roleId: z.uuid(),
  allBranches: z.boolean(),
  branchIds: z.array(z.uuid()).max(100),
}).refine((v) => v.allBranches || v.branchIds.length > 0, { path: ["branchIds"], message: "Pilih minimal satu cabang" });

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("users.manage");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await rateLimit(`staff-create:${ctx.user.id}:${ip}`, 20, 60 * 60_000);
  const input = schema.parse(await readJson(request));
  const admin = createSupabaseAdminClient();

  const [{ data: existingUsername }, { data: role }, { data: branches }, { data: subscription }, { count: memberCount }] = await Promise.all([
    admin.from("staff_accounts").select("id").eq("username", input.username).maybeSingle(),
    admin.from("roles").select("id,is_owner").eq("tenant_id", ctx.tenantId).eq("id", input.roleId).maybeSingle(),
    input.branchIds.length ? admin.from("branches").select("id").eq("tenant_id", ctx.tenantId).in("id", input.branchIds) : Promise.resolve({ data: [] as { id: string }[] }),
    admin.from("subscriptions").select("plans(max_users)").eq("tenant_id", ctx.tenantId).maybeSingle(),
    admin.from("tenant_users").select("id", { count: "exact", head: true }).eq("tenant_id", ctx.tenantId),
  ]);
  if (existingUsername) throw new HttpError(409, "username_taken", "Username sudah digunakan. Pilih username lain.");
  if (!role || role.is_owner) throw new HttpError(400, "invalid_role", "Role tidak valid");
  if ((branches ?? []).length !== input.branchIds.length) throw new HttpError(400, "invalid_branch", "Cabang tidak valid");
  const plan = Array.isArray(subscription?.plans) ? subscription.plans[0] : subscription?.plans;
  const maxUsers = plan?.max_users ?? 3;
  if ((memberCount ?? 0) >= maxUsers) throw new HttpError(402, "user_limit", `Paket saat ini maksimal ${maxUsers} pengguna.`);

  const authUserId = randomUUID();
  const email = `staff.${authUserId}@staff.bizni.invalid`;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: randomBytes(48).toString("base64url"),
    email_confirm: true,
    user_metadata: { full_name: input.name, account_type: "staff" },
  });
  if (createError || !created.user) throw new HttpError(500, "staff_create_failed", "Gagal membuat akun internal karyawan");

  let tenantUserId: string | null = null;
  try {
    const { data: member, error: memberError } = await admin.from("tenant_users").insert({
      tenant_id: ctx.tenantId,
      user_id: created.user.id,
      role_id: input.roleId,
      status: "active",
      all_branches: input.allBranches,
    }).select("id").single();
    if (memberError || !member) throw memberError ?? new Error("Gagal membuat keanggotaan karyawan");
    tenantUserId = member.id;

    if (!input.allBranches) {
      const { error: branchError } = await admin.from("tenant_user_branches").insert(
        input.branchIds.map((branchId) => ({ tenant_id: ctx.tenantId, tenant_user_id: member.id, branch_id: branchId })),
      );
      if (branchError) throw branchError;
    }

    const { error: accountError } = await admin.rpc("create_staff_account", {
      p_tenant_id: ctx.tenantId,
      p_tenant_user_id: member.id,
      p_username: input.username,
      p_pin: input.pin,
      p_created_by: ctx.user.id,
    });
    if (accountError) throw accountError;
    await admin.from("audit_logs").insert({
      tenant_id: ctx.tenantId,
      actor_id: ctx.user.id,
      action: "create",
      entity_type: "staff_accounts",
      entity_id: member.id,
      new_data: { username: input.username, role_id: input.roleId, all_branches: input.allBranches, branch_ids: input.allBranches ? [] : input.branchIds },
    });
    return NextResponse.json({ data: { id: member.id, username: input.username } }, { status: 201 });
  } catch (error) {
    if (tenantUserId) await admin.from("tenant_users").delete().eq("tenant_id", ctx.tenantId).eq("id", tenantUserId);
    await admin.auth.admin.deleteUser(created.user.id);
    if (error && typeof error === "object" && "code" in error) {
      const dbError = error as { code?: string; message: string };
      if (dbError.code === "23505") throw new HttpError(409, "username_taken", "Username sudah digunakan. Pilih username lain.");
      throw mapDatabaseError(dbError);
    }
    throw error;
  }
});
