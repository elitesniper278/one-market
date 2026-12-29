ALTER TABLE "PaymentAttempt" ADD COLUMN "providerCheckoutId" TEXT;
CREATE UNIQUE INDEX "PaymentAttempt_providerCheckoutId_key" ON "PaymentAttempt"("providerCheckoutId");