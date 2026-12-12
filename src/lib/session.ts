import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { prisma } from "./db";
import { tenantDb } from "./tenant-db";
import type { PermissionKey } from "./permissions";
import { ForbiddenError } from "./errors";
import { computeAccess, type AccessState } from "@/modules/billing/access";
import { getBillingProvider } from "@/modules/billing/provider";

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
  /** Subscription access (Phase 4). Read-only blocks every write permission on the server. */
  billing: { state: AccessState; readOnly: boolean; planKey: string; planName: string; endsAt: Date; daysLeft: number; writableUntil: Date };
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
      tenant: { select: { name: true, isDemo: true, subscription: { select: { planKey: true, status: true, currentPeriodEnd: true } } } },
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
    billing: (() => {
      const a = computeAccess(membership.tenant.subscription);
      // Safety: never lock a business that has no way to pay (gateway not configured yet).
      const readOnly = a.readOnly && getBillingProvider() !== null;
      return { state: a.state, readOnly, planKey: a.plan.key, planName: a.plan.name, endsAt: a.endsAt, daysLeft: a.daysLeft, writableUntil: a.writableUntil };
    })(),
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
  if (ctx.billing.readOnly && !allowedWhileReadOnly(permission))
    throw new ForbiddenError("Masa langganan berakhir. Data tetap aman dan bisa dilihat, tetapi perubahan dikunci sampai langganan diperpanjang di menu Langganan.");
  return ctx;
}

/** Reading, exporting and paying stay available when the subscription has lapsed; nothing is ever deleted. */
export function allowedWhileReadOnly(permission: PermissionKey): boolean {
  return permission.includes(".view") || permission === "report.export" || permission === "billing.manage";
}
