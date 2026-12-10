import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";

type AuditWriter = { auditLog: { create(args: { data: Prisma.AuditLogUncheckedCreateInput }): Promise<unknown> } };

export type AuditEntry = {
  tenantId: string | null;
  actorId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
};

/** Append-only audit trail (SYS-01, SEC-10). Pass the transaction client to keep it atomic. */
export async function writeAudit(db: AuditWriter, entry: AuditEntry) {
  let ip: string | null = null;
  let ua: string | null = null;
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
    ua = h.get("user-agent")?.slice(0, 300) ?? null;
  } catch {
    // outside a request (seed scripts, tests)
  }
  await db.auditLog.create({
    data: {
      tenantId: entry.tenantId,
      actorId: entry.actorId ?? null,
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
      ipAddress: ip?.slice(0, 45) ?? null,
      userAgent: ua,
    },
  });
}
