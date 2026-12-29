ALTER TABLE "Listing" ADD COLUMN "brandName" TEXT;
CREATE INDEX "Listing_countryCode_status_brandName_idx" ON "Listing"("countryCode", "status", "brandName");
