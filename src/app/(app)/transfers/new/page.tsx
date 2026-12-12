import type { Metadata } from "next";
import Link from "next/link";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { listDestinations } from "@/modules/transfers/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MapPinIcon } from "lucide-react";
import { TransferForm } from "./transfer-form";

export const metadata: Metadata = { title: "Kirim Stok" };

export default async function NewTransferPage() {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const [destinations, options] = await Promise.all([listDestinations(ctx), listVariantOptions(ctx.tenantId, ctx.activeOutletId)]);
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  return (
    <div className="grid gap-6">
      <PageHeader title="Kirim Stok ke Outlet Lain" description={`Barang diambil dari stok outlet ${outlet} saat transfer disimpan.`} />
      {destinations.length === 0 ? (
        <Card><CardContent>
          <EmptyState icon={MapPinIcon} title="Belum ada outlet lain" description="Tambahkan outlet kedua dulu sebelum mengirim stok.">
            {can(ctx, "settings.manage") && <Button asChild><Link href="/settings/outlets">Kelola outlet</Link></Button>}
          </EmptyState>
        </CardContent></Card>
      ) : (
        <TransferForm destinations={destinations} options={options.filter((o) => Number(o.quantity) > 0)} />
      )}
    </div>
  );
}
