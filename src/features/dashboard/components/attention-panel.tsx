"use client";
import Link from "next/link";
import { AlertTriangle, ChevronRight, CircleAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";

export interface AttentionItem {
  id: string;
  tone: "warning" | "danger";
  title: string;
  description?: string;
  href?: string;
  actionLabel?: string;
}

/**
 * "Apa yang harus saya lakukan hari ini?" — rendered only when something is
 * actually wrong. Stock alerts and stuck offline sales are the only entries;
 * subscription reminders live in the shell banner so they are not duplicated.
 */
export function AttentionPanel({ items, className }: { items: readonly AttentionItem[]; className?: string }) {
  if (items.length === 0) return null;
  const hasDanger = items.some((item) => item.tone === "danger");

  return (
    <Card className={cn("mb-4 border", hasDanger ? "border-red-200 bg-red-50/50" : "border-amber-200 bg-amber-50/50", className)}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">Perlu perhatian</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {items.map((item) => {
          const Icon = item.tone === "danger" ? CircleAlert : AlertTriangle;
          const body = (
            <div className="flex items-start gap-2.5 rounded-lg px-1 py-2">
              <Icon className={cn("mt-0.5 size-4 shrink-0", item.tone === "danger" ? "text-red-600" : "text-amber-600")} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{item.title}</p>
                {item.description ? <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p> : null}
              </div>
              {item.href && item.actionLabel ? (
                <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary">
                  {item.actionLabel}
                  <ChevronRight className="size-3.5" aria-hidden />
                </span>
              ) : null}
            </div>
          );

          return item.href ? (
            <Link key={item.id} href={item.href} className="block rounded-lg hover:bg-white/60">
              {body}
            </Link>
          ) : (
            <div key={item.id}>{body}</div>
          );
        })}
      </CardContent>
    </Card>
  );
}
