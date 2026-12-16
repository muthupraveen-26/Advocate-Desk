-- Phase 5: simplified clients/cases, fee status, task reminders, notifications.
-- Additive only: no client, case, court, task, payment or document row is deleted.

ALTER TABLE "cases" ADD COLUMN "feeStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "clients" ADD COLUMN "feeStatus" TEXT NOT NULL DEFAULT 'PENDING';

ALTER TABLE "tasks" ADD COLUMN "clientId" TEXT;
ALTER TABLE "tasks" ADD COLUMN "reminderAt" DATETIME;

-- Normalise the legacy task status name to the Phase 5 vocabulary. OVERDUE is
-- now derived at read time from dueDate, so existing rows are not destroyed.
UPDATE "tasks" SET "status" = 'PENDING' WHERE "status" = 'NOT_STARTED';
UPDATE "tasks" SET "status" = 'PENDING' WHERE "status" = 'OVERDUE';

ALTER TABLE "reminders" ADD COLUMN "firedAt" DATETIME;
ALTER TABLE "notifications" ADD COLUMN "dedupeKey" TEXT;
ALTER TABLE "user_settings" ADD COLUMN "browserNotifications" BOOLEAN NOT NULL DEFAULT true;

-- Remove duplicate delivery logs before adding the idempotency constraint.
DELETE FROM "reminder_logs"
WHERE "rowid" NOT IN (
  SELECT MIN("rowid") FROM "reminder_logs" GROUP BY "reminderId", "channel"
);

CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");
CREATE UNIQUE INDEX "reminder_logs_reminderId_channel_key" ON "reminder_logs"("reminderId", "channel");
CREATE INDEX "tasks_clientId_idx" ON "tasks"("clientId");
CREATE INDEX "tasks_reminderAt_idx" ON "tasks"("reminderAt");
CREATE INDEX "reminders_scheduledAt_isCancelled_idx" ON "reminders"("scheduledAt", "isCancelled");

-- SQLite cannot add a foreign key with ALTER TABLE. The application enforces
-- ownership/relationship checks; a fresh database created from schema.prisma
-- receives the full Task.clientId foreign key automatically.
