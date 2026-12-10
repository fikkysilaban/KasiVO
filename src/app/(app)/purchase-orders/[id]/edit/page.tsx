import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { getPurchaseOrder, supplierOptions } from "@/modules/purchasing/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { PurchaseOrderForm } from "../../po-form";
import { isoDate } from "../../format";

export const metadata: Metadata = { title: "Ubah PO" };

export default async function EditPurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]/edit">) {
  const ctx = await requireContext();
  if (!can(ctx, "purchase.manage")) return <Forbidden />;
  const { id } = await params;
  const data = await getPurchaseOrder(ctx, id);
  if (!data) notFound();
  if (data.po.status !== "DRAFT") redirect(`/purchase-orders/${id}`);
  const [suppliers, options] = await Promise.all([supplierOptions(ctx.tenantId), listVariantOptions(ctx.tenantId, data.po.outletId)]);
  const byId = new Map(options.map((o) => [o.id, o]));
  const lines = data.items.flatMap((i) => {
    const v = byId.get(i.variantId);
    return v ? [{ variant: v, quantity: i.quantityOrdered.toString(), unitCost: i.unitCost.toFixed(2).replace(/\.00$/, "") }] : [];
  });
  return (
    <div className="grid gap-6">
      <PageHeader title={`Ubah ${data.po.number}`} />
      <PurchaseOrderForm suppliers={suppliers} options={options}
        initial={{ id: data.po.id, supplierId: data.po.supplierId, expectedAt: isoDate(data.po.expectedAt), note: data.po.note ?? "", lines }} />
    </div>
  );
}
