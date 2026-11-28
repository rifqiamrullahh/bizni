"use client";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { forgotSchema } from "@/features/auth/schemas";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const form = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });

  async function onSubmit({ email }: z.infer<typeof forgotSchema>) {
    // Always show success: do not reveal whether the email is registered.
    await getSupabaseBrowserClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setSent(true);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Lupa password</CardTitle>
        <CardDescription>Masukkan email akun Anda, kami kirimkan tautan untuk membuat password baru.</CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <p className="text-sm">Jika email terdaftar, tautan reset password telah dikirim. Periksa kotak masuk atau folder spam.</p>
        ) : (
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
            </Field>
            <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
              Kirim tautan reset
            </Button>
          </form>
        )}
        <Link href="/login" className="mt-4 block text-center text-sm text-primary hover:underline">
          Kembali ke halaman masuk
        </Link>
      </CardContent>
    </Card>
  );
}
