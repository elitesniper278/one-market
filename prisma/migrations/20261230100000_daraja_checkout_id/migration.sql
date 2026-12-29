ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "providerCheckoutId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentAttempt_providerCheckoutId_key" ON "PaymentAttempt"("providerCheckoutId");