import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/context";
import { OnboardingForm } from "@/features/tenants/components/onboarding-form";

export const metadata: Metadata = { title: "Buat toko" };

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/onboarding");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-emerald-50 to-slate-50 px-4 py-10">
      <OnboardingForm emailVerified={Boolean(user.email_confirmed_at)} />
    </div>
  );
}
