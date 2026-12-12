import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listLabelOptions } from "@/modules/labels/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { LabelForm } from "./label-form";

export const metadata: Metadata = { title: "Cetak Label Barcode" };

export default async function LabelsPage() {
  const ctx = await requireContext();
  if (!can(ctx, "product.view")) return <Forbidden />;
  const options = await listLabelOptions(ctx.tenantId, ctx.activeOutletId);
  return (
    <div className="grid gap-6">
      <PageHeader title="Cetak Label Barcode" description="Pilih produk dan jumlah label, lalu cetak ke printer label atau kertas A4. Produk tanpa barcode memakai SKU." />
      <LabelForm options={options} />
    </div>
  );
}
