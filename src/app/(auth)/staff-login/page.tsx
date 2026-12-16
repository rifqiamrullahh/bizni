import type { Metadata } from "next";
import { StaffLoginForm } from "@/features/auth/components/staff-login-form";

export const metadata: Metadata = { title: "Login Karyawan" };

export default function StaffLoginPage() {
  return <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-4"><StaffLoginForm /></div>;
}
