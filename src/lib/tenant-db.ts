import { prisma } from "./db";

/**
 * Tenant-scoped Prisma client (SEC-03).
 * Every query on a tenant-owned model gets `tenantId` injected into its filter,
 * and every create gets `tenantId` set, so feature code cannot read or write
 * another tenant's rows even if it forgets the filter.
 * Child tables without tenantId (SaleItem, SalePayment, ...) are only reached
 * through their tenant-scoped parent.
 */
export const TENANT_MODELS = new Set([
  "TenantSetting", "Outlet", "Role", "Membership", "Category", "Product", "ProductVariant",
  "PriceHistory", "StockLevel", "StockMovement", "StockAdjustment", "Supplier", "PurchaseOrder",
  "Customer", "CashierShift", "Sale", "Refund", "DocumentSequence", "ExpenseCategory", "Expense",
  "AuditLog",
]);

type Args = Record<string, unknown> & { where?: unknown; data?: unknown; create?: unknown };

const WHERE_OPS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany",
  "update", "updateMany", "updateManyAndReturn", "delete", "deleteMany", "count", "aggregate", "groupBy", "upsert",
]);

export function scopeArgs(tenantId: string, operation: string, input: Args): Args {
  const args: Args = { ...(input ?? {}) };
  if (WHERE_OPS.has(operation)) {
    args.where = { ...((args.where as object) ?? {}), tenantId };
  }
  if (operation === "create") {
    args.data = { ...(args.data as object), tenantId };
  }
  if (operation === "createMany" || operation === "createManyAndReturn") {
    const data = args.data;
    args.data = Array.isArray(data) ? data.map((d) => ({ ...d, tenantId })) : { ...(data as object), tenantId };
  }
  if (operation === "upsert") {
    args.create = { ...(args.create as object), tenantId };
  }
  if ((operation === "update" || operation === "updateMany" || operation === "upsert") && args.data) {
    // Never allow moving a row to another tenant.
    const data = args.data as Record<string, unknown>;
    if ("tenantId" in data && data.tenantId !== tenantId) throw new Error("Perubahan tenant tidak diizinkan");
  }
  return args;
}

export function tenantDb(tenantId: string) {
  if (!tenantId) throw new Error("tenantId wajib diisi");
  return prisma.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          return query(scopeArgs(tenantId, operation, args as Args) as typeof args);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof tenantDb>;
