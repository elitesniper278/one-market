ALTER TYPE "NotificationStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';
ALTER TABLE "SellerProfile" ADD COLUMN "preferredNotificationChannel" TEXT NOT NULL DEFAULT 'SMS';

CREATE TYPE "SupplyReservationStatus" AS ENUM ('ACTIVE', 'RELEASED', 'EXPIRED', 'FULFILLED');

CREATE TABLE "SupplyReservation" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "inquiryId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "status" "SupplyReservationStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupplyReservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplyReservation_listingId_status_expiresAt_idx" ON "SupplyReservation"("listingId", "status", "expiresAt");
CREATE INDEX "SupplyReservation_sellerId_status_createdAt_idx" ON "SupplyReservation"("sellerId", "status", "createdAt");
CREATE INDEX "SupplyReservation_inquiryId_status_idx" ON "SupplyReservation"("inquiryId", "status");
