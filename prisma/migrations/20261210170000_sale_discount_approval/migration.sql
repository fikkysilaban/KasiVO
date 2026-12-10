-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "discountApprovedById" TEXT;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_discountApprovedById_fkey" FOREIGN KEY ("discountApprovedById") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

