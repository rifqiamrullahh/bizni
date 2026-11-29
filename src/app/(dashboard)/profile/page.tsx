import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ProfileForm } from "@/features/auth/components/profile-form";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const ctx = await requirePageContext();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select("full_name, phone").eq("id", ctx.user.id).single();
  return <ProfileForm email={ctx.user.email ?? ""} fullName={data?.full_name ?? ""} phone={data?.phone ?? ""} />;
}
