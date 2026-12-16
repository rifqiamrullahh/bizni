"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { apiFetch } from "@/lib/api/client";
import { APP_NAME } from "@/lib/branding";

export function StaffLoginForm() {
  const router = useRouter();
  const [values, setValues] = useState({ tenantSlug: "", username: "", pin: "" });
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      await apiFetch("/api/auth/staff-login", { method: "POST", json: values });
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Login gagal");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Login karyawan {APP_NAME}</CardTitle>
        <CardDescription>Masuk menggunakan kode usaha, username, dan PIN dari pemilik toko.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Kode usaha (slug)" htmlFor="tenant-slug" required>
            <Input id="tenant-slug" value={values.tenantSlug} onChange={(e) => setValues((v) => ({ ...v, tenantSlug: e.target.value.toLowerCase().trim() }))} autoComplete="organization" placeholder="nama-usaha" required />
          </Field>
          <Field label="Username" htmlFor="staff-username" required>
            <Input id="staff-username" value={values.username} onChange={(e) => setValues((v) => ({ ...v, username: e.target.value.toLowerCase().trim() }))} autoComplete="username" required />
          </Field>
          <Field label="PIN (6 angka)" htmlFor="staff-pin" required>
            <Input id="staff-pin" type="password" inputMode="numeric" maxLength={6} value={values.pin} onChange={(e) => setValues((v) => ({ ...v, pin: e.target.value.replace(/\D/g, "").slice(0, 6) }))} autoComplete="current-password" required />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={pending} disabled={values.pin.length !== 6 || !values.tenantSlug || !values.username}>Masuk</Button>
          <p className="text-center text-sm text-muted-foreground">
            Pemilik usaha? <Link href="/login" className="font-medium text-primary hover:underline">Login dengan email</Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
