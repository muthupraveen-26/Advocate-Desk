/**
 * Phase 3 security-test fixtures.
 *
 * Creates/refreshes ONLY clearly identified `@example.test` accounts used by
 * `phase3-security-tests.cjs`. It refuses to run in production and refuses any
 * non-test email domain, so it can never touch real advocate or administrator
 * accounts.
 *
 * Usage (from api/):
 *   PHASE3_TEST_PASSWORD='...' node scripts/tests/admin-rbac-test-fixtures.cjs
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('[phase3-test-fixtures] Refusing to run with NODE_ENV=production.');
  process.exit(1);
}
const PASSWORD = String(process.env.PHASE3_TEST_PASSWORD || '');
if (!PASSWORD) {
  console.error('[phase3-test-fixtures] Set PHASE3_TEST_PASSWORD to a disposable test password.');
  process.exit(1);
}

const prisma = new PrismaClient();

const ACCOUNTS = [
  { email: 'phase3-advocate@example.test', role: 'ADVOCATE', active: true, permissions: [] },
  { email: 'phase3-super@example.test', role: 'SUPER_ADMIN', active: true, permissions: [] },
  {
    email: 'phase3-admin@example.test',
    role: 'ADMIN',
    active: true,
    permissions: ['dashboard.view', 'templates.view', 'payments.view', 'refunds.view'],
  },
  { email: 'phase3-suspended@example.test', role: 'ADMIN', active: false, permissions: ['dashboard.view'] },
];

(async () => {
  const invalid = ACCOUNTS.filter((account) => !account.email.endsWith('@example.test'));
  if (invalid.length) {
    throw new Error('All fixture accounts must use the reserved @example.test domain.');
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const out = [];
  for (const account of ACCOUNTS) {
    const existing = await prisma.user.findUnique({ where: { email: account.email } });
    const data = {
      passwordHash,
      role: account.role,
      permissions: JSON.stringify(account.permissions),
      isActive: account.active,
      isEmailVerified: true,
      deletedAt: null,
      sessionVersion: 0,
      refreshToken: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    };
    let user;
    if (existing) {
      user = await prisma.user.update({ where: { id: existing.id }, data });
    } else {
      user = await prisma.user.create({
        data: {
          email: account.email,
          ...data,
          ...(account.role === 'ADVOCATE'
            ? { advocateProfile: { create: { name: 'Phase 3 Test Advocate' } } }
            : {}),
          settings: { create: {} },
        },
      });
    }
    out.push({ id: user.id, email: user.email, role: user.role, isActive: user.isActive });
  }
  console.log(JSON.stringify({ password: PASSWORD, accounts: out }, null, 2));
})().finally(() => prisma.$disconnect());
