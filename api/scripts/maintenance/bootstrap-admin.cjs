/**
 * One-time administrator bootstrap.
 *
 * Usage (from the api directory, on the server — never in a browser):
 *   ADMIN_EMAIL=admin@example.com \
 *   ADMIN_PASSWORD='Strong-Passw0rd!' \
 *   ADMIN_BOOTSTRAP_CONFIRM=CONFIRM \
 *   node scripts/bootstrap-admin.cjs
 *
 * Security model:
 *  • Credentials come ONLY from server-side environment variables. There are
 *    no hardcoded credentials, no HTTP endpoint and no frontend fallback.
 *  • Requires ADMIN_BOOTSTRAP_CONFIRM=CONFIRM so an accidental shell command
 *    cannot promote an account.
 *  • Refuses to run when an active SUPER_ADMIN already exists. This makes the
 *    bootstrap one-time; later administrators are created in the Admin Portal.
 *  • The designated existing account (if any) is promoted — an account is never
 *    auto-promoted just because its email appears in an editable profile field.
 *  • Passwords are hashed with bcrypt (12 rounds) and never stored in plaintext.
 *  • Creation/promotion is recorded in AuditLog.
 *  • Set ADMIN_BOOTSTRAP_DISABLED=true after the first administrator exists to
 *    hard-disable this script as defence in depth.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

function fail(message) {
  console.error(`\n[bootstrap-admin] ${message}\n`);
  process.exitCode = 1;
}

function assertStrongPassword(password) {
  if (password.length < 12) return 'Password must be at least 12 characters long.';
  if (!/[a-z]/.test(password)) return 'Password must include a lower-case letter.';
  if (!/[A-Z]/.test(password)) return 'Password must include an upper-case letter.';
  if (!/\d/.test(password)) return 'Password must include a number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol.';
  return null;
}

async function audit(userId, action, values) {
  await prisma.auditLog.create({
    data: {
      userId,
      actorRole: 'SUPER_ADMIN',
      action,
      result: 'SUCCESS',
      entity: 'User',
      entityId: userId,
      newValues: JSON.stringify(values).slice(0, 4000),
    },
  });
  await prisma.securityEvent.create({
    data: {
      action,
      userId,
      actorRole: 'SUPER_ADMIN',
      result: 'SUCCESS',
      reason: 'bootstrap-cli',
      metadata: JSON.stringify(values).slice(0, 4000),
    },
  });
}

(async () => {
  if (String(process.env.ADMIN_BOOTSTRAP_DISABLED || '').toLowerCase() === 'true') {
    return fail('Bootstrap is disabled by ADMIN_BOOTSTRAP_DISABLED=true.');
  }
  if (String(process.env.ADMIN_BOOTSTRAP_CONFIRM || '') !== 'CONFIRM') {
    return fail('Set ADMIN_BOOTSTRAP_CONFIRM=CONFIRM to confirm an intentional bootstrap run.');
  }

  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return fail('Set ADMIN_EMAIL to a valid administrator email address.');
  }

  // The bootstrap is locked by the existence of any active SUPER_ADMIN — not
  // by ADMIN_EMAILS or any client-editable value.
  const existingSuperAdmin = await prisma.user.findFirst({
    where: {
      deletedAt: null,
      isActive: true,
      role: 'SUPER_ADMIN',
    },
    orderBy: { createdAt: 'asc' },
  });

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existingSuperAdmin) {
    if (existing && existing.id === existingSuperAdmin.id) {
      console.log(
        `\n[bootstrap-admin] ${email} is already an active SUPER_ADMIN. Nothing to do.\n`,
      );
      return;
    }
    return fail(
      'An active SUPER_ADMIN already exists. Bootstrap is locked. ' +
        'Use the Admin Portal to create or promote additional administrators; all changes are audited.',
    );
  }

  if (existing) {
    if (existing.deletedAt) {
      return fail(`The account ${email} is deleted. Restore it or choose a different administrator email.`);
    }
    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: {
        role: 'SUPER_ADMIN',
        isActive: true,
        isEmailVerified: true,
        permissions: '[]', // implicit: SUPER_ADMIN holds every permission
        sessionVersion: { increment: 1 },
        refreshToken: null,
        ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}),
      },
    });
    await audit(updated.id, 'ADMIN_BOOTSTRAP_PROMOTED', {
      email,
      role: 'SUPER_ADMIN',
      previousRole: existing.role,
      via: 'bootstrap-cli',
    });
    console.log(`\n[bootstrap-admin] Existing account promoted: ${email} (SUPER_ADMIN).`);
    console.log('[bootstrap-admin] Bootstrap is now locked. Sign in at /admin/login and enable MFA.\n');
    return;
  }

  if (!password) {
    return fail(
      `No account exists for ${email}. Set ADMIN_PASSWORD to securely create it (never written to source).`,
    );
  }
  const strength = assertStrongPassword(password);
  if (strength) return fail(strength);

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: 'SUPER_ADMIN',
      permissions: '[]',
      isActive: true,
      isEmailVerified: true,
      passwordChangedAt: new Date(),
      settings: { create: {} },
    },
  });

  await audit(user.id, 'ADMIN_BOOTSTRAP_CREATED', {
    email,
    role: 'SUPER_ADMIN',
    via: 'bootstrap-cli',
  });

  console.log(`\n[bootstrap-admin] Administrator created: ${email} (role SUPER_ADMIN).`);
  console.log('[bootstrap-admin] Bootstrap is now locked. Sign in at /admin/login. Enable MFA in Admin Settings afterwards.\n');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
