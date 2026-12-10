import type { LucideIcon } from "lucide-react";
import { ArrowDownRightIcon, ArrowUpRightIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Change vs a previous period, e.g. "+12,5% vs kemarin". null = no previous data. */
export function Delta({ pct, label }: { pct: string | null; label: string }) {
  if (pct == null) return <span className="text-xs text-muted-foreground">Belum ada data {label}</span>;
  const n = Number(pct);
  const Icon = n < 0 ? ArrowDownRightIcon : ArrowUpRightIcon;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", n > 0 ? "text-success" : n < 0 ? "text-destructive" : "text-muted-foreground")}>
      {n !== 0 && <Icon className="size-3.5" />}
      {n > 0 ? "+" : ""}{pct.replace(".", ",")}% <span className="font-normal text-muted-foreground">{label}</span>
    </span>
  );
}

export function StatCard({ label, value, hint, icon: Icon, delta }: { label: string; value: string; hint?: string; icon: LucideIcon; delta?: { pct: string | null; label: string } }) {
  return (
    <Card className="gap-2 py-4">
      <CardContent className="flex items-start justify-between gap-3 px-4">
        <div className="min-w-0">
          <div className="text-sm text-muted-foreground">{label}</div>
          <div className="mt-1 text-xl font-semibold break-words sm:text-2xl tracking-tight text-brand tabular-nums">{value}</div>
          {delta && <div className="mt-1"><Delta {...delta} /></div>}
          {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent">
          <Icon className="size-4 text-primary" />
        </div>
      </CardContent>
    </Card>
  );
}
