import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { UserError } from "@/lib/errors";
import type { Prisma } from "@/generated/prisma/client";
import type { RegisterBusinessInput } from "./schemas";

type Tx = Prisma.TransactionClient;

/** Idempotently syncs the global permission catalogue from code. */
export async function syncPermissions(tx: Tx) {
  await tx.permission.createMany({
    data: Object.entries(PERMISSIONS).map(([key, description]) => ({
      key,
      module: key.split(".")[0],
      description,
    })),
    skipDuplicates: true,
  });
}

/** Creates the five default roles for a new tenant. Returns role ids by key. */
export async function createSystemRoles(tx: Tx, tenantId: string) {
  const ids = {} as Record<SystemRoleKey, string>;
  for (const [key, def] of Object.entries(SYSTEM_ROLES) as [SystemRoleKey, (typeof SYSTEM_ROLES)[SystemRoleKey]][]) {
    const role = await tx.role.create({
      data: {
        tenantId,
        key,
        name: def.name,
        isSystem: true,
        permissions: { create: def.permissions.map((permissionKey) => ({ permissionKey })) },
      },
    });
    ids[key] = role.id;
  }
  return ids;
}

function slugify(name: string) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "usaha";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Creates a Better Auth user with an email/password credential inside a transaction. */
export async function createCredentialUser(tx: Tx, input: { name: string; email: string; password: string }) {
  const existing = await tx.user.findUnique({ where: { email: input.email } });
  if (existing) throw new UserError("Email sudah terdaftar");
  const userId = randomUUID();
  await tx.user.create({ data: { id: userId, name: input.name, email: input.email } });
  await tx.account.create({
    data: {
      id: randomUUID(),
      userId,
      accountId: userId,
      providerId: "credential",
      password: await hashPassword(input.password),
    },
  });
  return userId;
}

/**
 * AUTH-03: business registration in ONE database transaction:
 * user + credential, tenant + settings, first outlet, default roles, owner membership, audit entry.
 */
export async function registerBusiness(input: RegisterBusinessInput, opts: { isDemo?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    await syncPermissions(tx);
    const userId = await createCredentialUser(tx, { name: input.ownerName, email: input.email, password: input.password });

    const tenant = await tx.tenant.create({
      data: {
        name: input.businessName,
        slug: slugify(input.businessName),
        email: input.email,
        isDemo: opts.isDemo ?? false,
        settings: { create: {} },
      },
    });
    const outlet = await tx.outlet.create({
      data: { tenantId: tenant.id, code: "OUT1", name: input.outletName },
    });
    const roles = await createSystemRoles(tx, tenant.id);
    const membership = await tx.membership.create({
      data: { tenantId: tenant.id, userId, roleId: roles.owner, allOutlets: true },
    });
    await tx.auditLog.create({
      data: {
        tenantId: tenant.id,
        actorId: membership.id,
        actorUserId: userId,
        action: "tenant.register",
        entityType: "Tenant",
        entityId: tenant.id,
        after: { businessName: input.businessName, outletName: input.outletName, email: input.email },
      },
    });
    return { userId, tenantId: tenant.id, outletId: outlet.id, membershipId: membership.id };
  });
}
