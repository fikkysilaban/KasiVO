"use client";
import { useActionState, useEffect, useState } from "react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { createInvoiceAction, type CheckoutState } from "@/modules/billing/actions";
import { LIMIT_LABELS, type LimitKind, type PlanKey } from "@/modules/billing/plans";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type PlanView = { key: PlanKey; name: string; tagline: string; monthlyPrice: number; limits: Record<LimitKind, number | null>; features: string[] };

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

export function PlanPicker({ plans, currentKey, usage, payable }: {
  plans: PlanView[]; currentKey: PlanKey | null; usage: Record<LimitKind, number>; payable: boolean;
}) {
  const [months, setMonths] = useState<1 | 12>(1);
  const [state, action, pending] = useActionState<CheckoutState, FormData>(createInvoiceAction, null);

  useEffect(() => {
    if (!state) return;
    if (!state.ok) toast.error(state.message ?? "Terjadi kesalahan");
    else if (state.url) window.location.assign(state.url);
  }, [state]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Pilih paket</h2>
        <div className="inline-flex rounded-lg border p-0.5" role="radiogroup" aria-label="Periode">
          {([1, 12] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
              className={`rounded-md px-3 py-1 text-sm ${months === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
              {m === 1 ? "Bulanan" : "Tahunan (hemat 2 bulan)"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const price = months === 12 ? p.monthlyPrice * 10 : p.monthlyPrice;
          const over = (Object.keys(usage) as LimitKind[]).filter((k) => p.limits[k] !== null && usage[k] > p.limits[k]!);
          return (
            <Card key={p.key} data-testid={`plan-${p.key}`}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">{p.name} {currentKey === p.key && <Badge variant="success">Paket Anda</Badge>}</CardTitle>
                <CardDescription>{p.tagline}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div>
                  <span className="text-2xl font-bold tabular-nums">{rupiah(price)}</span>
                  <span className="text-sm text-muted-foreground"> / {months === 12 ? "tahun" : "bulan"}</span>
                </div>
                <ul className="grid gap-1.5 text-sm">
                  {(Object.keys(p.limits) as LimitKind[]).map((k) => (
                    <li key={k} className="flex gap-2"><CheckIcon className="size-4 text-success" />
                      {p.limits[k] === null ? `${LIMIT_LABELS[k][0].toUpperCase()}${LIMIT_LABELS[k].slice(1)} tanpa batas` : `Hingga ${p.limits[k]!.toLocaleString("id-ID")} ${LIMIT_LABELS[k]}`}
                    </li>
                  ))}
                  {p.features.map((f) => <li key={f} className="flex gap-2"><CheckIcon className="size-4 text-success" />{f}</li>)}
                </ul>
                {over.length > 0 && (
                  <p className="text-xs text-destructive">Pemakaian Anda melebihi batas paket ini ({over.map((k) => `${usage[k]} ${LIMIT_LABELS[k]}`).join(", ")}).</p>
                )}
                <form action={action}>
                  <input type="hidden" name="planKey" value={p.key} />
                  <input type="hidden" name="months" value={months} />
                  <Button type="submit" className="w-full" disabled={!payable || pending || over.length > 0}>
                    {currentKey === p.key ? "Perpanjang" : "Pilih paket"} {p.name}
                  </Button>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
