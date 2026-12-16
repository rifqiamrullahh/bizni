"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/branding";
import { loginSchema, safeNextPath, type LoginInput } from "../schemas";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: LoginInput) {
    const { error } = await getSupabaseBrowserClient().auth.signInWithPassword(values);
    if (error) {
      toast.error(error.message === "Email not confirmed" ? "Email belum diverifikasi. Cek kotak masuk Anda." : "Email atau password salah");
      return;
    }
    router.replace(safeNextPath(params.get("next"), "/staff-login"));
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Masuk ke {APP_NAME}</CardTitle>
        <CardDescription>Kelola toko dan transaksi Anda.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...form.register("email")} />
          </Field>
          <Field label="Password" htmlFor="password" error={errors.password?.message}>
            <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...form.register("password")} />
          </Field>
          <div className="flex justify-end">
            <Link href="/forgot-password" className="text-sm text-primary hover:underline">
              Lupa password?
            </Link>
          </div>
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
            Masuk
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Karyawan? <Link href="/staff-login" className="font-medium text-primary hover:underline">Masuk dengan username & PIN</Link>
          </p>
          <p className="text-center text-sm text-muted-foreground">
            Belum punya akun?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Daftar gratis
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
