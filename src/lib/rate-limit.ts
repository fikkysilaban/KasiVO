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

  // One atomic statement (no interactive transaction): reset the window or increment.
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "rateLimit" ("id", "key", "count", "lastRequest")
    VALUES (${randomUUID()}, ${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN ${now} - "rateLimit"."lastRequest" > ${windowMs} THEN 1 ELSE "rateLimit"."count" + 1 END,
      "lastRequest" = CASE WHEN ${now} - "rateLimit"."lastRequest" > ${windowMs} THEN ${now} ELSE "rateLimit"."lastRequest" END
    RETURNING "count"`;
  const count = Number(rows[0]?.count ?? 0);

  if (count > opts.max) throw new UserError("Terlalu banyak percobaan. Coba lagi dalam beberapa menit.");
}
