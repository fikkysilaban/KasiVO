"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelInvoiceAction, refreshInvoiceAction } from "@/modules/billing/actions";
import { Button } from "@/components/ui/button";

export function InvoiceActions({ id, url }: { id: string; url: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string } | null>) =>
    start(async () => {
      const r = await fn();
      if (r?.ok) toast.success(r.message); else toast.error(r?.message ?? "Terjadi kesalahan");
      router.refresh();
    });
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {url && <Button size="sm" asChild><a href={url}>Bayar</a></Button>}
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => refreshInvoiceAction(id))}>Cek status</Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => cancelInvoiceAction(id))}>Batalkan</Button>
    </div>
  );
}
