import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/context";
import { OwnerSetupForm } from "@/features/auth/components/owner-setup-form";

export const metadata: Metadata = { title: "Aktifkan login Owner" };

export default async function OwnerSetupPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/owner-setup");
  return <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-4"><OwnerSetupForm /></div>;
}
