import "server-only";
import { tenantDb } from "@/lib/tenant-db";

export async function listMembers(tenantId: string) {
  const db = tenantDb(tenantId);
  return db.membership.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      isActive: true,
      allOutlets: true,
      jobTitle: true,
      phone: true,
      pinHash: true, // only turned into a boolean by the page; never sent to the client
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
      role: { select: { id: true, key: true, name: true } },
      outlets: { select: { outlet: { select: { id: true, name: true } } } },
    },
  });
}

export async function listRoles(tenantId: string) {
  return tenantDb(tenantId).role.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, key: true, name: true } });
}

export async function listOutletOptions(tenantId: string) {
  return tenantDb(tenantId).outlet.findMany({
    where: { deletedAt: null, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
}
