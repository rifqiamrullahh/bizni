"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, "Username 3–30 karakter dan tanpa spasi."),
  pin: z.string().regex(/^\d{6}$/, "PIN harus tepat 6 angka."),
});

export async function activateOwnerLoginAction(input: unknown): Promise<{ error?: string }> {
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
  await supabase.auth.signOut();
  redirect("/staff-login");
}
