import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Single Prisma client per server process.
 * In development, Next.js hot reload would otherwise create a new pool on every edit.
 * Tenant scoping is applied on top of this client in `tenant-db.ts`; never query
 * business tables with this raw client from feature code.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  // Direct connection string. Prisma Postgres' pooled URL could not start interactive
  // transactions from Vercel functions (P2028), so the app uses DATABASE_URL like migrations do.
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL belum diatur");
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      // Small pool per serverless instance; fail fast instead of hanging on a bad connection.
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
    }),
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
