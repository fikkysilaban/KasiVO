import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listVariantOptions } from "@/modules/inventory/queries";
import { supplierOptions } from "@/modules/purchasing/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { PurchaseOrderForm } from "../po-form";

export const metadata: Metadata = { title: "PO Baru" };

export default async function NewPurchaseOrderPage({ searchParams }: PageProps<"/purchase-orders/new">) {
  const ctx = await requireContext();
  if (!can(ctx, "purchase.manage")) return <Forbidden />;
  const sp = await searchParams;
  const [suppliers, options] = await Promise.all([supplierOptions(ctx.tenantId), listVariantOptions(ctx.tenantId, ctx.activeOutletId)]);
  const pre = typeof sp.supplier === "string" && suppliers.some((s) => s.id === sp.supplier) ? sp.supplier : "";
  const outlet = ctx.outlets.find((o) => o.id === ctx.activeOutletId)?.name;
  return (
    <div className="grid gap-6">
      <PageHeader title="Pesanan Pembelian Baru" description={`Barang akan masuk ke outlet ${outlet}`} />
      <PurchaseOrderForm suppliers={suppliers} options={options} initial={{ supplierId: pre, expectedAt: "", note: "", lines: [] }} />
    </div>
  );
}
