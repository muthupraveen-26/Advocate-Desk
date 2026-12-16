-- Phase 2: payments, refunds, permanent Advocate IDs and audit trails.
--
-- This migration is additive and non-destructive. It assumes the base
-- `document_payments`, `advocate_profiles` and `platform_settings` tables
-- created by 20261113000000_init.
--
-- Existing development databases were created with `prisma db push` before
-- migration history existed. Apply the equivalent changes safely with:
--   node scripts/apply-phase2-schema.cjs
-- instead of replaying this file against an already-populated database.

-- ── Permanent Advocate ID ───────────────────────────────────────────────────
ALTER TABLE "advocate_profiles" ADD COLUMN "advocateCode" TEXT;
CREATE UNIQUE INDEX "advocate_profiles_advocateCode_key" ON "advocate_profiles"("advocateCode");

-- ── Pricing / notification settings ─────────────────────────────────────────
ALTER TABLE "platform_settings" ADD COLUMN "advocateTemplateFee" INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE "platform_settings" ADD COLUMN "moderationEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "platform_settings" ADD COLUMN "purchaseAccessDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "platform_settings" ADD COLUMN "adminNotificationEmail" TEXT;
ALTER TABLE "platform_settings" ADD COLUMN "updatedByUserId" TEXT;

-- ── Immutable purchase snapshots & refund accounting ────────────────────────
ALTER TABLE "document_payments" ADD COLUMN "templateId" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "templateName" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "templateNameTA" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "templateType" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "priceSource" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'test';
ALTER TABLE "document_payments" ADD COLUMN "gatewayStatus" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "refundId" TEXT;
ALTER TABLE "document_payments" ADD COLUMN "refundAmount" INTEGER;
ALTER TABLE "document_payments" ADD COLUMN "refundedTotal" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "document_payments" ADD COLUMN "refundedAt" DATETIME;

CREATE INDEX "document_payments_templateId_idx" ON "document_payments"("templateId");
CREATE INDEX "document_payments_templateType_idx" ON "document_payments"("templateType");
CREATE INDEX "document_payments_mode_idx" ON "document_payments"("mode");
CREATE INDEX "document_payments_paidAt_idx" ON "document_payments"("paidAt");

-- ── Refund workflow ─────────────────────────────────────────────────────────
CREATE TABLE "refund_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paymentRecordId" TEXT NOT NULL,
    "advocateId" TEXT NOT NULL,
    "requestedAmount" INTEGER NOT NULL,
    "processedAmount" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "explanation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "adminNote" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" DATETIME,
    "approvedByUserId" TEXT,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "razorpayRefundId" TEXT,
    "refundGatewayStatus" TEXT,
    "processedAt" DATETIME,
    "failureReason" TEXT,
    "adminEmailSent" BOOLEAN NOT NULL DEFAULT false,
    "adminEmailError" TEXT,
    "advocateEmailSent" BOOLEAN NOT NULL DEFAULT false,
    "advocateEmailError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "refund_requests_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "document_payments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "refund_requests_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "refund_requests_paymentRecordId_key" ON "refund_requests"("paymentRecordId");
CREATE UNIQUE INDEX "refund_requests_razorpayRefundId_key" ON "refund_requests"("razorpayRefundId");
CREATE INDEX "refund_requests_advocateId_idx" ON "refund_requests"("advocateId");
CREATE INDEX "refund_requests_status_idx" ON "refund_requests"("status");
CREATE INDEX "refund_requests_createdAt_idx" ON "refund_requests"("createdAt");

-- ── Append-only payment/refund/download audit trail ─────────────────────────
CREATE TABLE "payment_audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "orderId" TEXT,
    "paymentId" TEXT,
    "refundId" TEXT,
    "actorUserId" TEXT,
    "actorRole" TEXT,
    "actorAdvocateId" TEXT,
    "metadata" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "payment_audit_logs_action_idx" ON "payment_audit_logs"("action");
CREATE INDEX "payment_audit_logs_orderId_idx" ON "payment_audit_logs"("orderId");
CREATE INDEX "payment_audit_logs_paymentId_idx" ON "payment_audit_logs"("paymentId");
CREATE INDEX "payment_audit_logs_refundId_idx" ON "payment_audit_logs"("refundId");
CREATE INDEX "payment_audit_logs_createdAt_idx" ON "payment_audit_logs"("createdAt");

-- ── Atomic counters ─────────────────────────────────────────────────────────
CREATE TABLE "app_counters" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);

-- ── Backfill permanent Advocate IDs for pre-existing profiles ───────────────
-- The counter is seeded and profiles are numbered deterministically by signup
-- order. Run `node scripts/backfill-advocate-codes.cjs` after deploying so the
-- unique index is honoured on databases that already contain profiles.
