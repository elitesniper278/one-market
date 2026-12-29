ALTER TABLE "SellerProfile" ADD COLUMN "contactPhone" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN "notificationsOptIn" BOOLEAN NOT NULL DEFAULT false;
CREATE TYPE "InspectionStatus" AS ENUM ('REQUESTED','ACCEPTED','SCHEDULED','IN_PROGRESS','PASSED','FAILED','CANCELLED');
CREATE TYPE "FreightStatus" AS ENUM ('REQUESTED','QUOTED','BOOKED','IN_TRANSIT','DELIVERED','CANCELLED','FAILED');
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED','SENT','FAILED');
CREATE TABLE "QualityInspection" (
 "id" TEXT NOT NULL, "listingId" TEXT NOT NULL, "orderId" TEXT, "buyerId" TEXT NOT NULL, "sellerId" TEXT NOT NULL,
 "inspectorName" TEXT, "inspectorOrganization" TEXT, "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "scheduledAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "inspectionLocation" TEXT NOT NULL, "scope" TEXT NOT NULL,
 "gradeClaimed" TEXT, "findings" TEXT, "reportReference" TEXT, "status" "InspectionStatus" NOT NULL DEFAULT 'REQUESTED',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "QualityInspection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QualityInspection_listingId_status_idx" ON "QualityInspection"("listingId","status");
CREATE INDEX "QualityInspection_buyerId_createdAt_idx" ON "QualityInspection"("buyerId","createdAt");
CREATE INDEX "QualityInspection_sellerId_createdAt_idx" ON "QualityInspection"("sellerId","createdAt");
CREATE TABLE "FreightRequest" (
 "id" TEXT NOT NULL, "inquiryId" TEXT, "orderId" TEXT, "buyerId" TEXT NOT NULL, "sellerId" TEXT NOT NULL,
 "pickupLocation" TEXT NOT NULL, "deliveryLocation" TEXT NOT NULL, "cargoDescription" TEXT NOT NULL, "quantity" INTEGER NOT NULL,
 "requiresColdChain" BOOLEAN NOT NULL DEFAULT false, "temperatureMinC" DOUBLE PRECISION, "temperatureMaxC" DOUBLE PRECISION,
 "requestedPickupAt" TIMESTAMP(3), "carrierName" TEXT, "vehicleType" TEXT, "quotedCostMinor" BIGINT,
 "currency" VARCHAR(3) NOT NULL DEFAULT 'KES', "trackingReference" TEXT, "proofReference" TEXT,
 "status" "FreightStatus" NOT NULL DEFAULT 'REQUESTED', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "FreightRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FreightRequest_buyerId_status_createdAt_idx" ON "FreightRequest"("buyerId","status","createdAt");
CREATE INDEX "FreightRequest_sellerId_status_createdAt_idx" ON "FreightRequest"("sellerId","status","createdAt");
CREATE TABLE "SupplyConfirmation" (
 "id" TEXT NOT NULL, "listingId" TEXT NOT NULL, "sellerId" TEXT NOT NULL, "confirmedQuantity" INTEGER NOT NULL,
 "availableUntil" TIMESTAMP(3), "expectedNextRestock" TIMESTAMP(3), "note" TEXT, "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SupplyConfirmation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplyConfirmation_listingId_confirmedAt_idx" ON "SupplyConfirmation"("listingId","confirmedAt");
CREATE INDEX "SupplyConfirmation_sellerId_confirmedAt_idx" ON "SupplyConfirmation"("sellerId","confirmedAt");
CREATE TABLE "NotificationOutbox" (
 "id" TEXT NOT NULL, "recipientUserId" TEXT, "recipientPhone" TEXT, "channel" TEXT NOT NULL, "template" TEXT NOT NULL,
 "payload" JSONB NOT NULL, "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED', "providerReference" TEXT,
 "failureReason" TEXT, "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3), "sentAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NotificationOutbox_status_nextAttemptAt_createdAt_idx" ON "NotificationOutbox"("status","nextAttemptAt","createdAt");
CREATE TABLE "UssdSession" (
 "id" TEXT NOT NULL, "sessionCode" TEXT NOT NULL, "phoneNumber" TEXT NOT NULL, "serviceCode" TEXT,
 "currentStep" TEXT NOT NULL DEFAULT 'MENU', "state" JSONB, "expiresAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "UssdSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UssdSession_sessionCode_key" ON "UssdSession"("sessionCode");
CREATE INDEX "UssdSession_phoneNumber_expiresAt_idx" ON "UssdSession"("phoneNumber","expiresAt");
