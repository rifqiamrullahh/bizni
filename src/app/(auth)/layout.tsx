import Link from "next/link";
import { Store } from "lucide-react";
import { APP_NAME } from "@/lib/branding";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-emerald-50 to-slate-50 px-4 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2 text-lg font-semibold text-emerald-700">
        <span className="rounded-lg bg-emerald-600 p-1.5 text-white">
          <Store className="size-5" aria-hidden />
        </span>
        {APP_NAME}
      </Link>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
