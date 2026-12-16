"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { activateOwnerLoginAction } from "@/features/auth/actions";

export function OwnerSetupForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const result = await activateOwnerLoginAction({ username, pin });
      if ("error" in result) toast.error(result.error);
      else { router.replace("/staff-login"); router.refresh(); }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal mengaktifkan login Owner.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">Aktifkan login Owner</CardTitle>
        <CardDescription>Buat username dan PIN untuk masuk ke dashboard. Gunakan email Owner yang sudah diverifikasi.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Username Owner" htmlFor="owner-username" required hint="3–30 karakter, huruf kecil, angka, titik, strip atau underscore.">
            <Input id="owner-username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().trim())} autoComplete="username" required />
          </Field>
          <Field label="PIN Owner (6 angka)" htmlFor="owner-pin" required hint="Jangan gunakan 123456 atau tanggal lahir.">
            <Input id="owner-pin" type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="new-password" required />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={pending} disabled={!username || pin.length !== 6}>Simpan dan masuk</Button>
        </form>
      </CardContent>
    </Card>
  );
}
