import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { prisma } from "./db";
import { tenantDb } from "./tenant-db";
import type { PermissionKey } from "./permissions";
import { ForbiddenError } from "./errors";

export { ForbiddenError };

export const OUTLET_COOKIE = "kasivo_outlet";

export type AppContext = {
  userId: string;
  userName: string;
  email: string;
  membershipId: string;
  tenantId: string;
  tenantName: string;
  isDemo: boolean;
  roleKey: string;
  roleName: string;
  permissions: ReadonlySet<string>;
  /** Outlets this member may act on. */
  outlets: { id: string; name: string; code: string; timezone: string }[];
  activeOutletId: string;
};

/** Resolves user, tenant, role, outlets and permissions on the server (AUTH-09). */
export const getContext = cache(async (): Promise<AppContext | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  if (session.user.status === "DISABLED") return null;

  const membership = await prisma.membership.findFirst({
    where: { userId: session.user.id, isActive: true, tenant: { status: { in: ["TRIAL", "ACTIVE"] } } },
    orderBy: { createdAt: "asc" },
    include: {
      tenant: { select: { name: true, isDemo: true } },
      role: { include: { permissions: { select: { permissionKey: true } } } },
      outlets: { select: { outletId: true } },
    },
  });
  if (!membership) return null;

  const db = tenantDb(membership.tenantId);
  const outlets = await db.outlet.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      ...(membership.allOutlets ? {} : { id: { in: membership.outlets.map((o) => o.outletId) } }),
    },
    select: { id: true, name: true, code: true, timezone: true },
    orderBy: { createdAt: "asc" },
  });
  if (outlets.length === 0) return null;

  const wanted = (await cookies()).get(OUTLET_COOKIE)?.value;
  const activeOutletId = outlets.find((o) => o.id === wanted)?.id ?? outlets[0].id;

  return {
    userId: session.user.id,
    userName: session.user.name,
    email: session.user.email,
    membershipId: membership.id,
    tenantId: membership.tenantId,
    tenantName: membership.tenant.name,
    isDemo: membership.tenant.isDemo,
    roleKey: membership.role.key,
    roleName: membership.role.name,
    permissions: new Set(membership.role.permissions.map((p) => p.permissionKey)),
    outlets,
    activeOutletId,
  };
});

/** For pages and layouts: sends signed-out users to the login page. */
export async function requireContext(): Promise<AppContext> {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  return ctx;
}

export function can(ctx: AppContext, permission: PermissionKey): boolean {
  return ctx.permissions.has(permission);
}

/** For Server Actions: authenticated context with the permission, or throws. */
export async function requirePermission(permission: PermissionKey): Promise<AppContext> {
  const ctx = await getContext();
  if (!ctx) throw new ForbiddenError("Sesi berakhir, silakan masuk kembali");
  if (!can(ctx, permission)) throw new ForbiddenError();
  return ctx;
}
