import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { OpnameForm } from "./opname-form";

export const metadata: Metadata = { title: "Stok Opname Baru" };

export default async function NewOpnamePage() {
  const ctx = await requireContext();
  if (!can(ctx, "inventory.manage")) return <Forbidden />;
  const options = (await listVariantOptions(ctx.tenantId, ctx.activeOutletId)).map((o) => ({ ...o, costPrice: "0" }));
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  return (
    <div className="grid gap-6">
      <PageHeader title="Stok Opname Baru" description={`Outlet ${outlet}. Isi hasil hitung fisik hanya untuk produk yang Anda hitung; yang kosong tidak diubah.`} />
      <OpnameForm options={options} />
    </div>
  );
}
