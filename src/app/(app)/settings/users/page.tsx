import type { Metadata } from "next";
import { requireContext, can } from "@/lib/session";
import { listMembers, listOutletOptions, listRoles } from "@/modules/users/queries";
import { PageHeader } from "@/components/shared/page-header";
import { Forbidden } from "@/components/shared/forbidden";
import { UsersManager } from "./users-manager";

export const metadata: Metadata = { title: "Pengguna & Akses" };

export default async function UsersPage() {
  const ctx = await requireContext();
  if (!can(ctx, "employee.manage")) return <Forbidden />;
  const [members, roles, outlets] = await Promise.all([listMembers(ctx.tenantId), listRoles(ctx.tenantId), listOutletOptions(ctx.tenantId)]);

  return (
    <div className="grid gap-6">
      <PageHeader title="Pengguna & Akses" description="Tambah karyawan, atur peran dan outlet yang boleh mereka akses." />
      <UsersManager
        currentMembershipId={ctx.membershipId}
        isOwner={ctx.roleKey === "owner"}
        roles={roles}
        outlets={outlets}
        members={members.map((m) => ({
          id: m.id,
          name: m.user.name,
          email: m.user.email,
          isActive: m.isActive,
          allOutlets: m.allOutlets,
          role: m.role,
          outletIds: m.outlets.map((o) => o.outlet.id),
          outletNames: m.outlets.map((o) => o.outlet.name),
        }))}
      />
    </div>
  );
}
