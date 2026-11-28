"use client";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetSchema } from "@/features/auth/schemas";

type Values = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const form = useForm<Values>({ resolver: zodResolver(resetSchema), defaultValues: { password: "", confirmPassword: "" } });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit({ password }: Values) {
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ password });
    if (error) {
      toast.error("Sesi reset tidak valid atau kedaluwarsa. Minta tautan baru.");
      return;
    }
    toast.success("Password berhasil diperbarui");
    router.replace("/dashboard");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Buat password baru</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Password baru" htmlFor="password" error={errors.password?.message}>
            <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
          </Field>
          <Field label="Konfirmasi password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
            <Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} />
          </Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>
            Simpan password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
