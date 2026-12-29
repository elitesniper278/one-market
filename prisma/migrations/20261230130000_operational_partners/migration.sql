DO $body$ BEGIN CREATE TYPE "OperationalPartnerKind" AS ENUM ('CARRIER','INSPECTOR'); EXCEPTION WHEN duplicate_object THEN NULL; END $body$;
DO $body$ BEGIN CREATE TYPE "OperationalPartnerStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED'); EXCEPTION WHEN duplicate_object THEN NULL; END $body$;
CREATE TABLE IF NOT EXISTS "OperationalPartner" (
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
ALTER TABLE "QualityInspection" ADD COLUMN IF NOT EXISTS "partnerId" TEXT, ADD COLUMN IF NOT EXISTS "partnerReference" TEXT;
ALTER TABLE "FreightRequest" ADD COLUMN IF NOT EXISTS "partnerId" TEXT, ADD COLUMN IF NOT EXISTS "partnerReference" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "OperationalPartner_credentialHash_key" ON "OperationalPartner"("credentialHash");
CREATE INDEX IF NOT EXISTS "OperationalPartner_kind_status_idx" ON "OperationalPartner"("kind", "status");
DO $body$ BEGIN ALTER TABLE "QualityInspection" ADD CONSTRAINT "QualityInspection_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "OperationalPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $body$;
DO $body$ BEGIN ALTER TABLE "FreightRequest" ADD CONSTRAINT "FreightRequest_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "OperationalPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $body$;
