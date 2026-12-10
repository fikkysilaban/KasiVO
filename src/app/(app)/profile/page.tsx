import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireContext, can } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { ChangePasswordForm } from "./change-password-form";
import { PinForm } from "./pin-form";

export const metadata: Metadata = { title: "Akun Saya" };

export default async function ProfilePage() {
  const ctx = await requireContext();
  const m = await prisma.membership.findUnique({ where: { id: ctx.membershipId }, select: { pinHash: true } });
  return (
    <div className="grid max-w-xl gap-6">
      <PageHeader title="Akun Saya" description={`Akun ${ctx.email}. Semua sesi lain akan diakhiri setelah kata sandi diubah.`} />
      <ChangePasswordForm />
      <PinForm hasPin={m?.pinHash != null} canApprove={can(ctx, "pos.discount.unlimited")} />
    </div>
  );
}
