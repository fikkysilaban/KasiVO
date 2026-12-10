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
  // Prisma Postgres on Vercel exposes a pooled URL for app traffic; migrations use the direct one.
  const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL belum diatur");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
