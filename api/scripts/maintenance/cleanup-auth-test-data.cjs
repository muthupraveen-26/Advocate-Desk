/**
 * Phase 6 test-data cleanup.
 *
 * Deletes ONLY records that carry the [TEST DATA] marker (or TEST- case-number
 * prefix) for the reserved test advocate. Payment, template, purchase and
 * genuine practice records are never touched.
 *
 * Usage (from api/):
 *   npm run cleanup:phase6-test-data
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const MARK = '[TEST DATA]';

function refuse(message) {
  console.error(`[phase6-cleanup] ${message}`);
  process.exit(1);
}

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  refuse('Refusing to run with NODE_ENV=production.');
}
if (!process.argv.includes('--confirm') && process.env.PHASE6_CLEANUP_CONFIRM !== 'REMOVE_PHASE6_TEST_DATA') {
  refuse('Re-run with --confirm to remove marked test data only.');
}
if (!String(process.env.DATABASE_URL || '').trim()) {
  refuse('DATABASE_URL is not set. Refusing to guess a database.');
}

const TARGET_EMAIL = String(process.env.PHASE6_TEST_EMAIL || 'phase3-advocate@example.test')
  .trim()
  .toLowerCase();
if (!TARGET_EMAIL.endsWith('@example.test')) {
  refuse('PHASE6_TEST_EMAIL must use the reserved @example.test domain.');
}

(async () => {
  const user = await prisma.user.findUnique({
    where: { email: TARGET_EMAIL },
    include: { advocateProfile: true },
  });
  if (!user || !user.advocateProfile) {
    refuse(`No advocate profile for ${TARGET_EMAIL}. Nothing to clean.`);
  }
  const advocateId = user.advocateProfile.id;

  const clients = await prisma.client.findMany({
    where: { advocateId, name: { startsWith: MARK }, phone: { startsWith: '90000001' } },
    select: { id: true },
  });
  const cases = await prisma.case.findMany({
    where: {
      advocateId,
      OR: [{ caseNumber: { startsWith: 'TEST/' } }, { caseTitle: { startsWith: MARK } }],
    },
    select: { id: true },
  });
  const casesByClient = clients.length
    ? await prisma.clientCase.findMany({
        where: { clientId: { in: clients.map((c) => c.id) } },
        select: { caseId: true },
      })
    : [];
  const caseIds = Array.from(new Set([...cases.map((c) => c.id), ...casesByClient.map((c) => c.caseId)]));
  const clientIds = clients.map((c) => c.id);

  const tasks = await prisma.task.findMany({
    where: {
      advocateId,
      OR: [
        { title: { startsWith: MARK } },
        ...(caseIds.length ? [{ caseId: { in: caseIds } }] : []),
        ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
      ],
    },
    select: { id: true },
  });
  const taskIds = tasks.map((t) => t.id);

  const result = await prisma.$transaction(async (tx) => {
    const notifications = await tx.notification.deleteMany({
      where: { userId: user.id, OR: [{ title: { startsWith: MARK } }, { message: { startsWith: MARK } }] },
    });
    const reminders = await tx.reminder.deleteMany({
      where: {
        advocateId,
        OR: [
          { title: { startsWith: MARK } },
          ...(taskIds.length ? [{ taskId: { in: taskIds } }] : []),
        ],
      },
    });
    const calendar = await tx.calendarEvent.deleteMany({
      where: {
        advocateId,
        OR: [
          { title: { startsWith: MARK } },
          ...(caseIds.length ? [{ caseId: { in: caseIds } }] : []),
        ],
      },
    });
    const deletedTasks = await tx.task.deleteMany({
      where: { id: { in: taskIds } },
    });
    const hearings = await tx.hearing.deleteMany({
      where: { caseId: { in: caseIds } },
    });
    const links = await tx.clientCase.deleteMany({
      where: {
        OR: [
          { clientId: { in: clientIds } },
          { caseId: { in: caseIds } },
        ],
      },
    });
    const deletedCases = await tx.case.deleteMany({
      where: { id: { in: caseIds }, advocateId },
    });
    const deletedClients = await tx.client.deleteMany({
      where: { id: { in: clientIds }, advocateId },
    });
    const courts = await tx.court.deleteMany({
      where: { advocateId, name: { startsWith: MARK } },
    });
    return {
      notifications: notifications.count,
      reminders: reminders.count,
      calendarEvents: calendar.count,
      tasks: deletedTasks.count,
      hearings: hearings.count,
      clientCaseLinks: links.count,
      cases: deletedCases.count,
      clients: deletedClients.count,
      courts: courts.count,
    };
  });

  const residue = await prisma.client.count({
    where: { advocateId, name: { startsWith: MARK } },
  });
  console.log(
    JSON.stringify(
      {
        advocate: TARGET_EMAIL,
        deleted: result,
        residueMarkedClients: residue,
        note: 'Only marked test records were removed. Payments, templates, purchases and genuine records were untouched.',
      },
      null,
      2,
    ),
  );
  if (residue > 0) process.exitCode = 2;
})().finally(() => prisma.$disconnect());
