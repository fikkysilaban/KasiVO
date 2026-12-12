import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { UserError } from "@/lib/errors";
import type { Prisma } from "@/generated/prisma/client";
import type { RegisterBusinessInput } from "./schemas";
import { startTrial } from "@/modules/billing/trial";

type Tx = Prisma.TransactionClient;

/** Generous limits for multi-step writes over a network to a managed database. */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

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

/** Creates the five default roles for a new tenant in two queries. Returns role ids by key. */
export async function createSystemRoles(tx: Tx, tenantId: string) {
  const entries = Object.entries(SYSTEM_ROLES) as [SystemRoleKey, (typeof SYSTEM_ROLES)[SystemRoleKey]][];
  const roles = await tx.role.createManyAndReturn({
    data: entries.map(([key, def]) => ({ tenantId, key, name: def.name, isSystem: true })),
    select: { id: true, key: true },
  });
  const ids = Object.fromEntries(roles.map((r) => [r.key, r.id])) as Record<SystemRoleKey, string>;
  await tx.rolePermission.createMany({
    data: entries.flatMap(([key, def]) => def.permissions.map((permissionKey) => ({ roleId: ids[key], permissionKey }))),
  });
  return ids;
}

function slugify(name: string) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "usaha";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/**
 * Creates a Better Auth user with an email/password credential inside a transaction.
 * Hash the password BEFORE opening the transaction (scrypt is slow; keep transactions short).
 */
export async function createCredentialUser(tx: Tx, input: { name: string; email: string; passwordHash: string }) {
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
      password: input.passwordHash,
    },
  });
  return userId;
}

/**
 * AUTH-03: business registration in ONE database transaction:
 * user + credential, tenant + settings, first outlet, default roles, owner membership, audit entry.
 */
export async function registerBusiness(input: RegisterBusinessInput, opts: { isDemo?: boolean } = {}) {
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    await syncPermissions(tx);
    const userId = await createCredentialUser(tx, { name: input.ownerName, email: input.email, passwordHash });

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
    await startTrial(tx, tenant.id, { isDemo: opts.isDemo });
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
  }, TX_OPTIONS);
}
