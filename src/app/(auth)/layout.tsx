import Link from "next/link";
import { Store } from "lucide-react";
import { APP_NAME } from "@/lib/branding";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-blue-50 via-slate-50 to-white px-4 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2 text-lg font-semibold text-primary">
        <span className="rounded-xl bg-gradient-to-br from-primary to-blue-400 p-1.5 text-primary-foreground shadow-lg shadow-blue-500/20">
          <Store className="size-5" aria-hidden />
        </span>
        {APP_NAME}
      </Link>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
