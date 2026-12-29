ALTER TABLE "SupplierInquiry"
  ADD COLUMN "requestGroupId" TEXT,
  ADD COLUMN "quotedUnitPriceMinor" BIGINT,
  ADD COLUMN "transportCostMinor" BIGINT,
  ADD COLUMN "packagingCostMinor" BIGINT,
  ADD COLUMN "otherCostMinor" BIGINT,
  ADD COLUMN "quoteCurrency" VARCHAR(3),
  ADD COLUMN "quotedGrade" TEXT,
  ADD COLUMN "quotedQualityNotes" TEXT,
  ADD COLUMN "quotedTransportMode" TEXT,
  ADD COLUMN "quotedDeliveryDays" INTEGER,
  ADD COLUMN "quotedDeliveryDate" TIMESTAMP(3),
  ADD COLUMN "quoteValidUntil" TIMESTAMP(3),
  ADD COLUMN "quoteTerms" TEXT,
  ADD COLUMN "quoteSubmittedAt" TIMESTAMP(3),
  ADD COLUMN "buyerDecisionAt" TIMESTAMP(3);

CREATE INDEX "SupplierInquiry_requestGroupId_createdAt_idx"
  ON "SupplierInquiry"("requestGroupId", "createdAt");
