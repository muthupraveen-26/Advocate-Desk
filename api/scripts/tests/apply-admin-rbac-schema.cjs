/**
 * Safely apply the Phase 3 administrator RBAC/session schema.
 *
 * Additive and idempotent: only adds missing columns/tables/indexes and never
 * drops or rewrites existing data. Existing ADMIN accounts are given a
 * conservative explicit permission set once; SUPER_ADMIN accounts need no
 * permissions because they implicitly hold all of them.
 *
 * Usage: node scripts/apply-phase3-schema.cjs
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

/** Conservative permissions for ADMIN accounts that predate Phase 3. */
const LEGACY_ADMIN_PERMISSIONS = [
  'dashboard.view',
  'templates.view',
  'templates.manage',
  'templates.moderate',
  'payments.view',
  'revenue.view',
  'refunds.view',
  'refunds.review',
  'advocates.view',
  'documents.view',
  'settings.view',
  'system.view',
  'security.view',
  'audit.view',
];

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

async function main() {
  // ── Per-account permissions and session version ──────────────────────────
  await addColumn('users', 'permissions', `TEXT NOT NULL DEFAULT '[]'`);
  await addColumn('users', 'sessionVersion', 'INTEGER NOT NULL DEFAULT 0');

  // ── Actor role / result on audit entries ─────────────────────────────────
  await addColumn('audit_logs', 'actorRole', 'TEXT');
  await addColumn('audit_logs', 'result', 'TEXT');
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "audit_logs_action_idx" ON "audit_logs"("action")`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "audit_logs_result_idx" ON "audit_logs"("result")`,
  );

  // ── Anonymous / pre-authentication security events ───────────────────────
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "security_events" (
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
    )`,
  );
  for (const column of ['action', 'email', 'createdAt']) {
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "security_events_${column}_idx" ON "security_events"("${column}")`,
    );
  }

  // ── One-time explicit permission grant for pre-existing ADMINs ───────────
  const legacyAdmins = await prisma.user.findMany({
    where: { role: 'ADMIN', deletedAt: null },
    select: { id: true, email: true, permissions: true },
  });
  for (const admin of legacyAdmins) {
    let current = [];
    try {
      current = JSON.parse(admin.permissions || '[]');
    } catch {
      current = [];
    }
    if (!Array.isArray(current) || current.length === 0) {
      await prisma.user.update({
        where: { id: admin.id },
        data: { permissions: JSON.stringify(LEGACY_ADMIN_PERMISSIONS) },
      });
      console.log(`granted legacy ADMIN permissions to ${admin.email}`);
    }
  }

  console.log('Phase 3 schema is up to date.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
