/**
 * Safely apply the Phase 2 payment/refund schema to an existing database.
 *
 * The development database predates the Prisma migration history and was built
 * with `prisma db push`. Running `prisma migrate deploy` on it would try to
 * replay the initial migration and fail on existing tables. This script is
 * additive and idempotent: it only creates missing tables/indexes and adds
 * missing columns. It never drops, renames or rewrites existing data.
 *
 * Usage: node scripts/apply-phase2-schema.cjs
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function tableExists(table) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
    table,
  );
  return rows.length > 0;
}

async function columnExists(table, column) {
  const rows = await prisma.$queryRawUnsafe(`PRAGMA table_info("${table}")`);
  return rows.some((row) => row.name === column);
}

async function addColumn(table, column, definition) {
  if (!(await tableExists(table))) {
    console.log(`skip ${table}.${column}: table does not exist`);
    return;
  }
  if (await columnExists(table, column)) return;
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`,
  );
  console.log(`added ${table}.${column}`);
}

async function exec(label, sql) {
  await prisma.$executeRawUnsafe(sql);
  console.log(label);
}

async function main() {
  // ── Advocate permanent ID ────────────────────────────────────────────────
  await addColumn('advocate_profiles', 'advocateCode', 'TEXT');
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "advocate_profiles_advocateCode_key" ON "advocate_profiles"("advocateCode")`,
  );

  // ── Platform pricing / notification settings ─────────────────────────────
  await addColumn('platform_settings', 'advocateTemplateFee', 'INTEGER NOT NULL DEFAULT 1000');
  await addColumn('platform_settings', 'moderationEnabled', 'BOOLEAN NOT NULL DEFAULT false');
  await addColumn('platform_settings', 'purchaseAccessDays', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('platform_settings', 'adminNotificationEmail', 'TEXT');
  await addColumn('platform_settings', 'updatedByUserId', 'TEXT');

  // ── Immutable purchase snapshots & refund accounting ─────────────────────
  await addColumn('document_payments', 'templateId', 'TEXT');
  await addColumn('document_payments', 'templateName', 'TEXT');
  await addColumn('document_payments', 'templateNameTA', 'TEXT');
  await addColumn('document_payments', 'templateType', 'TEXT');
  await addColumn('document_payments', 'priceSource', 'TEXT');
  await addColumn('document_payments', 'mode', "TEXT NOT NULL DEFAULT 'test'");
  await addColumn('document_payments', 'gatewayStatus', 'TEXT');
  await addColumn('document_payments', 'refundId', 'TEXT');
  await addColumn('document_payments', 'refundAmount', 'INTEGER');
  await addColumn('document_payments', 'refundedTotal', 'INTEGER NOT NULL DEFAULT 0');
  await addColumn('document_payments', 'refundedAt', 'DATETIME');

  // ── Refund workflow ──────────────────────────────────────────────────────
  await exec(
    'ensured refund_requests',
    `CREATE TABLE IF NOT EXISTS "refund_requests" (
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
    )`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "refund_requests_paymentRecordId_key" ON "refund_requests"("paymentRecordId")`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "refund_requests_razorpayRefundId_key" ON "refund_requests"("razorpayRefundId")`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "refund_requests_advocateId_idx" ON "refund_requests"("advocateId")`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "refund_requests_status_idx" ON "refund_requests"("status")`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "refund_requests_createdAt_idx" ON "refund_requests"("createdAt")`,
  );

  // ── Append-only payment audit log ────────────────────────────────────────
  await exec(
    'ensured payment_audit_logs',
    `CREATE TABLE IF NOT EXISTS "payment_audit_logs" (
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
    )`,
  );
  for (const column of ['action', 'orderId', 'paymentId', 'refundId', 'createdAt']) {
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "payment_audit_logs_${column}_idx" ON "payment_audit_logs"("${column}")`,
    );
  }

  // ── Atomic counters ──────────────────────────────────────────────────────
  await exec(
    'ensured app_counters',
    `CREATE TABLE IF NOT EXISTS "app_counters" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" INTEGER NOT NULL DEFAULT 0,
      "updatedAt" DATETIME NOT NULL
    )`,
  );

  // ── Extra reporting indexes (safe if already present) ────────────────────
  for (const column of ['templateId', 'templateType', 'mode', 'paidAt']) {
    if (await columnExists('document_payments', column)) {
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "document_payments_${column}_idx" ON "document_payments"("${column}")`,
      );
    }
  }

  console.log('Phase 2 schema is up to date.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
