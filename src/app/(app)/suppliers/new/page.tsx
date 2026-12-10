import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Pemasok Baru" };

export default async function NewSupplierPage() {
  const ctx = await requireContext();
  if (!can(ctx, "supplier.manage")) return <Forbidden />;
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader title="Pemasok Baru" />
      <SupplierForm initial={{ name: "", contactName: "", phone: "", email: "", address: "", npwp: "", note: "" }} />
    </div>
  );
}
