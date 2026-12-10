import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Pelanggan Baru" };

export default async function NewCustomerPage() {
  const ctx = await requireContext();
  if (!can(ctx, "customer.manage")) return <Forbidden />;
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader title="Pelanggan Baru" />
      <CustomerForm initial={{ name: "", phone: "", email: "", address: "", note: "" }} />
    </div>
  );
}
