"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/states";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetSchema } from "../schemas";

export function ProfileForm({ email, fullName, phone }: { email: string; fullName: string; phone: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState({ fullName, phone });
  const [pw, setPw] = useState({ password: "", confirmPassword: "" });
  const [busy, setBusy] = useState<"profile" | "password" | null>(null);

  async function saveProfile() {
    const name = profile.fullName.trim();
    const ph = profile.phone.replace(/[^0-9+]/g, "");
    if (name.length < 2) return toast.error("Nama minimal 2 karakter");
    if (ph && !/^[0-9+]{6,20}$/.test(ph)) return toast.error("Nomor telepon tidak valid");
    setBusy("profile");
    const supabase = getSupabaseBrowserClient();
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("profiles").update({ full_name: name, phone: ph || null }).eq("id", auth.user?.id ?? "");
    await supabase.auth.updateUser({ data: { full_name: name } });
    setBusy(null);
    if (error) return toast.error("Gagal menyimpan profil");
    toast.success("Profil diperbarui");
    router.refresh();
  }

  async function changePassword() {
    const parsed = resetSchema.safeParse(pw);
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? "Password tidak valid");
    setBusy("password");
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ password: parsed.data.password });
    setBusy(null);
    if (error) return toast.error(error.message);
    setPw({ password: "", confirmPassword: "" });
    toast.success("Password diubah");
  }

  return (
    <div className="max-w-xl">
      <PageHeader title="Profil saya" description={email} />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Data diri</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label="Nama lengkap" htmlFor="pf-name">
            <Input id="pf-name" value={profile.fullName} maxLength={120} onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))} />
          </Field>
          <Field label="Telepon" htmlFor="pf-phone">
            <Input id="pf-phone" inputMode="tel" value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} />
          </Field>
          <Button loading={busy === "profile"} onClick={() => void saveProfile()}>Simpan</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ganti password</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Field label="Password baru" htmlFor="pf-pw" hint="Minimal 8 karakter, huruf dan angka">
            <Input id="pf-pw" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw((p) => ({ ...p, password: e.target.value }))} />
          </Field>
          <Field label="Konfirmasi password" htmlFor="pf-pw2">
            <Input id="pf-pw2" type="password" autoComplete="new-password" value={pw.confirmPassword} onChange={(e) => setPw((p) => ({ ...p, confirmPassword: e.target.value }))} />
          </Field>
          <Button variant="outline" loading={busy === "password"} onClick={() => void changePassword()}>Ubah password</Button>
        </CardContent>
      </Card>
    </div>
  );
}
