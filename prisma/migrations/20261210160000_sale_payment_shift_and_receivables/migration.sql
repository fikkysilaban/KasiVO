-- AlterTable
ALTER TABLE "SalePayment" ADD COLUMN     "idempotencyKey" VARCHAR(64),
ADD COLUMN     "note" VARCHAR(300),
ADD COLUMN     "receivedById" TEXT,
ADD COLUMN     "shiftId" TEXT;

-- CreateIndex
CREATE INDEX "SalePayment_shiftId_idx" ON "SalePayment"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "SalePayment_saleId_idempotencyKey_key" ON "SalePayment"("saleId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "SalePayment" ADD CONSTRAINT "SalePayment_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "CashierShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePayment" ADD CONSTRAINT "SalePayment_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill: payments taken at checkout went into the sale's shift drawer.
UPDATE "SalePayment" p SET "shiftId" = s."shiftId" FROM "Sale" s WHERE s."id" = p."saleId" AND p."shiftId" IS NULL;

-- New permissions for pay-later sales and receivable settlement, granted to owner/admin/manager/cashier system roles.
INSERT INTO "Permission" ("key", "module", "description") VALUES
  ('pos.sale.paylater', 'pos', 'Menjual dengan bayar nanti (kasbon)'),
  ('receivable.manage', 'receivable', 'Melihat piutang dan mencatat pelunasan')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionKey")
SELECT r."id", k.key FROM "Role" r CROSS JOIN (VALUES ('pos.sale.paylater'), ('receivable.manage')) AS k(key)
WHERE r."isSystem" AND r."key" IN ('owner', 'admin', 'manager', 'cashier')
ON CONFLICT DO NOTHING;
