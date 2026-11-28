"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction } from "@/features/tenants/actions";

export function AcceptInvitation({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Anda masuk sebagai <b>{email}</b>.
      </p>
      <Button
        className="w-full"
        loading={pending}
        onClick={() =>
          start(async () => {
            const result = await acceptInvitationAction(token);
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            toast.success("Berhasil bergabung");
            router.replace("/dashboard");
            router.refresh();
          })
        }
      >
        Terima undangan
      </Button>
    </div>
  );
}
