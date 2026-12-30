ALTER TABLE "RefundRequest" ADD COLUMN IF NOT EXISTS "providerRefundId" TEXT;
ALTER TABLE "RefundRequest" ADD COLUMN IF NOT EXISTS "providerRefundStatus" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "RefundRequest_providerRefundId_key" ON "RefundRequest"("providerRefundId");
