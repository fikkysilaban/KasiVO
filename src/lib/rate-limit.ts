import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * Fixed-window limiter for Server Actions that Better Auth's HTTP limiter does not cover
 * (SEC-08). Stored in the same `rateLimit` table Better Auth uses, with a "kasivo:" prefix.
 */
export async function rateLimit(scope: string, opts: { max: number; windowSec: number }) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const key = `kasivo:${scope}:${ip}`;
  const now = BigInt(Date.now());
  const windowMs = BigInt(opts.windowSec * 1000);

  const count = await prisma.$transaction(async (tx) => {
    const row = await tx.rateLimit.findUnique({ where: { key } });
    if (!row || now - row.lastRequest > windowMs) {
      await tx.rateLimit.upsert({
        where: { key },
        create: { id: randomUUID(), key, count: 1, lastRequest: now },
        update: { count: 1, lastRequest: now },
      });
      return 1;
    }
    const updated = await tx.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
    return updated.count;
  });

  if (count > opts.max) throw new UserError("Terlalu banyak percobaan. Coba lagi dalam beberapa menit.");
}
