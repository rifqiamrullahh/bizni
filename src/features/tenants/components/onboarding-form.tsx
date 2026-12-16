"use client";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { BUSINESS_TYPES, onboardingSchema, slugify, type OnboardingInput } from "@/features/auth/schemas";
import { createTenantAction } from "../actions";

export function OnboardingForm({ emailVerified }: { emailVerified: boolean }) {
  const router = useRouter();
  const form = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { name: "", slug: "", businessType: "retail", branchName: "Toko Pusat", phone: "", address: "" },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;

  async function onSubmit(values: OnboardingInput) {
    const result = await createTenantAction(values);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Toko berhasil dibuat");
    router.replace("/staff-login");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle className="text-xl">Siapkan toko Anda</CardTitle>
        <CardDescription>Data ini dapat diubah kapan saja di Pengaturan.</CardDescription>
      </CardHeader>
      <CardContent>
        {!emailVerified ? (
          <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">Verifikasi email Anda terlebih dahulu melalui tautan yang kami kirim.</p>
        ) : null}
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <Field label="Nama usaha" htmlFor="name" error={errors.name?.message} required>
            <Input
              id="name"
              {...form.register("name", {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  if (!dirtyFields.slug) form.setValue("slug", slugify(e.target.value));
                },
              })}
            />
          </Field>
          <Field label="Alamat toko (ID unik)" htmlFor="slug" error={errors.slug?.message} hint="Contoh: toko-batik-sekar" required>
            <Input id="slug" {...form.register("slug")} />
          </Field>
          <Field label="Jenis usaha" htmlFor="businessType" error={errors.businessType?.message} required>
            <NativeSelect id="businessType" {...form.register("businessType")}>
              {BUSINESS_TYPES.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Nama cabang pertama" htmlFor="branchName" error={errors.branchName?.message} required>
            <Input id="branchName" {...form.register("branchName")} />
          </Field>
          <Field label="Nomor WhatsApp toko" htmlFor="phone" error={errors.phone?.message}>
            <Input id="phone" inputMode="tel" placeholder="08xxxxxxxxxx" {...form.register("phone")} />
          </Field>
          <Field label="Alamat" htmlFor="address" error={errors.address?.message}>
            <Textarea id="address" rows={2} {...form.register("address")} />
          </Field>
          <Button type="submit" size="lg" loading={isSubmitting} disabled={!emailVerified}>
            Buat toko & mulai
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
