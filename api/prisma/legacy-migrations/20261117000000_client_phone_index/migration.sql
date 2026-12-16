-- Phase 5 follow-up: fast client lookup by mobile number.
-- Additive only. No existing row is modified or deleted.

CREATE INDEX IF NOT EXISTS "clients_phone_idx" ON "clients"("phone");
