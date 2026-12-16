-- Phase 6: password management, email verification and future-ready Email OTP.
-- Additive only. No existing user, password hash, session or historical row is
-- deleted or rewritten by this migration.

-- Email verification evidence (existing isEmailVerified/emailVerifyToken kept).
ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" DATETIME;
ALTER TABLE "users" ADD COLUMN "emailVerifyExpiry" DATETIME;

-- Email OTP challenges (disabled by default; no rows are created while
-- EMAIL_OTP_ENABLED=false). Only a keyed hash of the code is stored.
CREATE TABLE "email_otps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "userId" TEXT,
    "purpose" TEXT NOT NULL DEFAULT 'LOGIN',
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "consumedAt" DATETIME,
    "lastSentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "email_otps_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "email_otps_email_purpose_createdAt_idx" ON "email_otps"("email", "purpose", "createdAt");
CREATE INDEX "email_otps_expiresAt_idx" ON "email_otps"("expiresAt");
