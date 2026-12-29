CREATE TYPE "OperationalPartnerKind" AS ENUM ('CARRIER', 'INSPECTOR');
CREATE TYPE "OperationalPartnerStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');
CREATE TABLE "OperationalPartner" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "OperationalPartnerKind" NOT NULL,
  "status" "OperationalPartnerStatus" NOT NULL DEFAULT 'PENDING',
  "contactName" TEXT,
  "contactEmail" TEXT,
  "contactPhone" TEXT,
  "serviceRegions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "supportsColdChain" BOOLEAN NOT NULL DEFAULT false,
  "credentialHash" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OperationalPartner_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "QualityInspection" ADD COLUMN "partnerId" TEXT, ADD COLUMN "partnerReference" TEXT;
ALTER TABLE "FreightRequest" ADD COLUMN "partnerId" TEXT, ADD COLUMN "partnerReference" TEXT;
CREATE UNIQUE INDEX "OperationalPartner_credentialHash_key" ON "OperationalPartner"("credentialHash");
CREATE INDEX "OperationalPartner_kind_status_idx" ON "OperationalPartner"("kind", "status");
ALTER TABLE "QualityInspection" ADD CONSTRAINT "QualityInspection_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "OperationalPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FreightRequest" ADD CONSTRAINT "FreightRequest_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "OperationalPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;
