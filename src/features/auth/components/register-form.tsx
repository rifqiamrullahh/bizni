"use client";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/branding";
import { registerSchema, type RegisterInput } from "../schemas";

export function RegisterForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "", username: "", pin: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: RegisterInput) {
    const { data, error } = await getSupabaseBrowserClient().auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { full_name: values.fullName },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
      },
    });
    if (error || !data.user) {
      toast.error(error?.message.includes("registered") ? "Email sudah terdaftar" : "Pendaftaran gagal, coba lagi");
      return;
    }

    const reserve = await fetch("/api/auth/owner-registration", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: data.user.id, email: values.email, username: values.username, pin: values.pin }),
    });
    if (!reserve.ok) {
      const body = await reserve.json().catch(() => null);
      toast.error(body?.error?.message ?? "Gagal menyimpan username dan PIN Owner. Silakan coba daftar kembali.");
      return;
    }
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <MailCheck className="size-10 text-primary" aria-hidden />
          <p className="text-lg font-semibold">Cek email Anda</p>
          <p className="text-sm text-muted-foreground">
            Tautan verifikasi dikirim ke <b>{sentTo}</b>. Setelah verifikasi, lanjutkan membuat toko. Username dan PIN Owner sudah diamankan.
          </p>
          <Link href="/login" className="text-sm text-primary hover:underline">Kembali ke halaman masuk</Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Daftar {APP_NAME}</CardTitle>
        <CardDescription>Gratis 14 hari, tanpa kartu kredit. Buat identitas Owner untuk login operasional.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Nama lengkap" htmlFor="fullName" error={errors.fullName?.message}>
            <Input id="fullName" autoComplete="name" {...form.register("fullName")} />
          </Field>
          <Field label="Email" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
          </Field>
          <Field label="Password" htmlFor="password" error={errors.password?.message} hint="Minimal 8 karakter, berisi huruf dan angka">
            <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
          </Field>
          <Field label="Konfirmasi password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
            <Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} />
          </Field>
          <div className="border-t pt-4">
            <p className="mb-3 text-sm font-semibold">Identitas login Owner</p>
            <Field label="Username" htmlFor="username" error={errors.username?.message} hint="3–30 karakter, tanpa spasi. Harus unik.">
              <Input id="username" autoComplete="username" autoCapitalize="none" {...form.register("username")} />
            </Field>
            <div className="mt-4">
              <Field label="PIN" htmlFor="pin" error={errors.pin?.message} hint="6 angka. Jangan gunakan PIN yang mudah ditebak.">
                <Input id="pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} {...form.register("pin")} />
              </Field>
            </div>
          </div>
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>Buat akun</Button>
          <p className="text-center text-sm text-muted-foreground">
            Sudah punya akun? <Link href="/login" className="font-medium text-primary hover:underline">Masuk</Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
