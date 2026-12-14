import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/context";
import { APP_NAME } from "@/lib/branding";
import { AcceptInvitation } from "@/features/team/components/accept-invitation";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Undangan" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-4">
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4 p-6 text-center">
          <h1 className="text-lg font-semibold">Undangan bergabung ke {APP_NAME}</h1>
          {user ? (
            <AcceptInvitation token={token} email={user.email ?? ""} />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Masuk atau daftar menggunakan email yang menerima undangan, lalu buka tautan ini lagi.</p>
              <div className="flex justify-center gap-2">
                <Link className="text-primary hover:underline" href={`/login?next=/invite/${encodeURIComponent(token)}`}>
                  Masuk
                </Link>
                <span>·</span>
                <Link className="text-primary hover:underline" href="/register">
                  Daftar
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
