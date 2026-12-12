import "server-only";
import { prisma } from "@/lib/db";

export async function listRolesWithPermissions(tenantId: string) {
  const roles = await prisma.role.findMany({
    where: { tenantId },
    orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
    include: { permissions: { select: { permissionKey: true } }, _count: { select: { memberships: true } } },
  });
  const order = ["owner", "admin", "manager", "cashier", "inventory"];
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  roles.sort((a, b) => rank(a.key) - rank(b.key));
  return roles.map((r) => ({ id: r.id, key: r.key, name: r.name, isSystem: r.isSystem, members: r._count.memberships, permissions: r.permissions.map((p) => p.permissionKey).sort() }));
}
export type RoleRow = Awaited<ReturnType<typeof listRolesWithPermissions>>[number];
