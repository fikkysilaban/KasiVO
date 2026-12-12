-- CreateEnum
CREATE TYPE "GatewayPaymentStatus" AS ENUM ('PENDING', 'PAID', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "PaymentGateway" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "secretKeyEnc" TEXT NOT NULL,
    "callbackTokenEnc" TEXT NOT NULL,
    "webhookKey" VARCHAR(40) NOT NULL,
    "isLive" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "connectedById" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PaymentGateway_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatewayPayment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "providerRef" VARCHAR(120) NOT NULL,
    "referenceId" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "qrString" TEXT NOT NULL,
    "status" "GatewayPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "paidAt" TIMESTAMPTZ(6),
    "saleId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "GatewayPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentGateway_tenantId_key" ON "PaymentGateway"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentGateway_webhookKey_key" ON "PaymentGateway"("webhookKey");

-- CreateIndex
CREATE UNIQUE INDEX "GatewayPayment_referenceId_key" ON "GatewayPayment"("referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "GatewayPayment_saleId_key" ON "GatewayPayment"("saleId");

-- CreateIndex
CREATE INDEX "GatewayPayment_tenantId_outletId_status_idx" ON "GatewayPayment"("tenantId", "outletId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GatewayPayment_provider_providerRef_key" ON "GatewayPayment"("provider", "providerRef");

-- AddForeignKey
ALTER TABLE "PaymentGateway" ADD CONSTRAINT "PaymentGateway_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatewayPayment" ADD CONSTRAINT "GatewayPayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatewayPayment" ADD CONSTRAINT "GatewayPayment_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
