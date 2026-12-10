import type { Metadata } from "next";
import { requireContext } from "@/lib/session";
import { PageHeader } from "@/components/shared/page-header";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Ubah Kata Sandi" };

export default async function ProfilePage() {
  const ctx = await requireContext();
  return (
    <div className="grid max-w-xl gap-6">
      <PageHeader title="Ubah Kata Sandi" description={`Akun ${ctx.email}. Semua sesi lain akan diakhiri setelah kata sandi diubah.`} />
      <ChangePasswordForm />
    </div>
  );
}
