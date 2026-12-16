-- Phase 3: administrator RBAC, permission-based authorization, session
-- revocation and pre-authentication security events.
--
-- Additive and non-destructive. Existing development databases can apply the
-- equivalent changes safely with:
--   node scripts/apply-phase3-schema.cjs

ALTER TABLE "users" ADD COLUMN "permissions" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "users" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "audit_logs" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "audit_logs" ADD COLUMN "result" TEXT;
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");
CREATE INDEX "audit_logs_result_idx" ON "audit_logs"("result");

CREATE TABLE "security_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "action" TEXT NOT NULL,
  "email" TEXT,
  "userId" TEXT,
  "actorRole" TEXT,
  "result" TEXT NOT NULL DEFAULT 'SUCCESS',
  "reason" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "metadata" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "security_events_action_idx" ON "security_events"("action");
CREATE INDEX "security_events_email_idx" ON "security_events"("email");
CREATE INDEX "security_events_createdAt_idx" ON "security_events"("createdAt");
