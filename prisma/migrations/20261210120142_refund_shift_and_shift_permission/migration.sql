-- AlterTable
ALTER TABLE "Refund" ADD COLUMN     "shiftId" TEXT;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "CashierShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- New permission "shift.manage", granted to existing owner/admin/manager system roles.
INSERT INTO "Permission" ("key", "module", "description")
VALUES ('shift.manage', 'shift', 'Melihat dan menutup shift semua kasir')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionKey")
SELECT r."id", 'shift.manage' FROM "Role" r WHERE r."isSystem" AND r."key" IN ('owner', 'admin', 'manager')
ON CONFLICT DO NOTHING;
