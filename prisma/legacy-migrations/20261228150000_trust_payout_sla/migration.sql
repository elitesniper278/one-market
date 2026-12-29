ALTER TABLE "Complaint"
  ADD COLUMN "firstResponseDueAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '24 hours'),
  ADD COLUMN "resolutionTargetAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '72 hours'),
  ADD COLUMN "firstResponseAt" TIMESTAMP(3),
  ADD COLUMN "lastResponseAt" TIMESTAMP(3);

CREATE INDEX "Complaint_status_firstResponseDueAt_idx" ON "Complaint"("status", "firstResponseDueAt");
CREATE INDEX "Complaint_status_resolutionTargetAt_idx" ON "Complaint"("status", "resolutionTargetAt");

CREATE TABLE "ComplaintMessage" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "staffReply" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ComplaintMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ComplaintMessage_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ComplaintMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ComplaintMessage_complaintId_createdAt_idx" ON "ComplaintMessage"("complaintId", "createdAt");

ALTER TABLE "PayoutRequest" ADD COLUMN "estimatedPayoutAt" TIMESTAMP(3);
