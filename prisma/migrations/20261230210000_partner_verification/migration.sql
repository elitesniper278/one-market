ALTER TABLE "OperationalPartner"
  ADD COLUMN "legalEntityVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "regulatoryEvidenceVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "insuranceVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "slaApprovedAt" TIMESTAMP(3),
  ADD COLUMN "dataProcessingApprovedAt" TIMESTAMP(3),
  ADD COLUMN "pilotPassedAt" TIMESTAMP(3);
