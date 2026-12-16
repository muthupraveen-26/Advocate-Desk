/**
 * Phase 6 development-only fictional test data.
 *
 * SAFETY
 *  - Refuses to run when NODE_ENV=production.
 *  - Requires the explicit --confirm flag.
 *  - Attaches data only to a reserved @example.test advocate account.
 *  - Every record carries the "[TEST DATA]" marker / TEST- prefixes.
 *  - Does not touch payments, templates, purchases or other real records.
 *
 * Usage (from api/):
 *   npm run seed:phase6-test-data
 *   PHASE6_TEST_EMAIL=phase3-advocate@example.test node scripts/seed-phase6-test-data.cjs --confirm
 *
 * Cleanup:
 *   npm run cleanup:phase6-test-data
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const MARK = '[TEST DATA]';
const CONFIRM = 'SEED_PHASE6_TEST_DATA';

function refuse(message) {
  console.error(`[phase6-seed] ${message}`);
  process.exit(1);
}

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  refuse('Refusing to seed with NODE_ENV=production.');
}
if (!process.argv.includes('--confirm') && process.env.PHASE6_SEED_CONFIRM !== CONFIRM) {
  refuse(`This is an intentional development command. Re-run with --confirm (or PHASE6_SEED_CONFIRM=${CONFIRM}).`);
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

const day = 24 * 60 * 60 * 1000;
const at = (offsetDays, hour = 10, minute = 30) => {
  const d = new Date(Date.now() + offsetDays * day);
  d.setHours(hour, minute, 0, 0);
  return d;
};

const CLIENTS = [
  {
    key: 'arjun',
    name: `${MARK} Arjun Kumar`,
    phone: '9000000101',
    email: 'arjun.kumar@example.test',
    address: '12 Test Nagar, Chennai',
    notes: `${MARK} Fictional client with two linked cases.`,
    feeStatus: 'PENDING',
  },
  {
    key: 'meera',
    name: `${MARK} Meera Ramesh`,
    phone: '9000000102',
    email: 'meera.ramesh@example.test',
    address: '45 Sample Street, Coimbatore',
    notes: `${MARK} Fictional family and maintenance matters.`,
    feeStatus: 'RECEIVED',
  },
  {
    key: 'suresh',
    name: `${MARK} Suresh Babu`,
    phone: '9000000103',
    email: 'suresh.babu@example.test',
    address: '7 Demo Colony, Madurai',
    notes: `${MARK} Fictional property and writ matters.`,
    feeStatus: 'PENDING',
  },
  {
    key: 'fathima',
    name: `${MARK} Fathima Noor`,
    phone: '9000000104',
    email: 'fathima.noor@example.test',
    address: '23 Mock Road, Trichy',
    notes: `${MARK} Fictional motor accident claim.`,
    feeStatus: 'RECEIVED',
  },
  {
    key: 'karthik',
    name: `${MARK} Karthik Selvam`,
    phone: '9000000105',
    email: 'karthik.selvam@example.test',
    address: '9 Placeholder Avenue, Salem',
    notes: `${MARK} Fictional consumer complaint.`,
    feeStatus: 'PENDING',
  },
  {
    key: 'lakshmi',
    name: `${MARK} Lakshmi Devi`,
    phone: '9000000106',
    email: 'lakshmi.devi@example.test',
    address: '88 Specimen Lane, Chennai',
    notes: `${MARK} Fictional bail application.`,
    feeStatus: 'PENDING',
  },
  {
    key: 'vivek',
    name: `${MARK} Vivek Anand`,
    phone: '9000000107',
    email: 'vivek.anand@example.test',
    address: '31 Dummy Street, Vellore',
    notes: `${MARK} Fictional criminal case.`,
    feeStatus: 'RECEIVED',
  },
  {
    key: 'priya',
    name: `${MARK} Priya Natarajan`,
    phone: '9000000108',
    email: 'priya.natarajan@example.test',
    address: '5 Fictional Cross, Chennai',
    notes: `${MARK} Fictional client intentionally without a case (tests client-only creation).`,
    feeStatus: 'PENDING',
  },
];

const COURTS = [
  { key: 'city', name: `${MARK} Chennai City Civil Court`, location: 'Chennai', district: 'Chennai' },
  { key: 'high', name: `${MARK} Madras High Court`, location: 'Chennai', district: 'Chennai' },
  { key: 'mm', name: `${MARK} Egmore Metropolitan Magistrate Court`, location: 'Egmore, Chennai', district: 'Chennai' },
  { key: 'family', name: `${MARK} Family Court Chennai`, location: 'Chennai', district: 'Chennai' },
];

const CASES = [
  {
    key: 'civil',
    client: 'arjun',
    court: 'city',
    caseTitle: `${MARK} Arjun Kumar vs. Bluewave Traders`,
    caseNumber: 'TEST/CS/2026/001',
    caseType: 'Civil Suit',
    status: 'ACTIVE',
    feeStatus: 'PENDING',
    priority: 'HIGH',
    nextHearingOffset: 3,
    description: `${MARK} Fictional civil suit for recovery of money.`,
  },
  {
    key: 'cheque',
    client: 'arjun',
    court: 'mm',
    caseTitle: `${MARK} Arjun Kumar vs. Greenfield Agencies`,
    caseNumber: 'TEST/CC/2026/002',
    caseType: 'Cheque Bounce Case',
    status: 'PENDING',
    feeStatus: 'RECEIVED',
    priority: 'MEDIUM',
    nextHearingOffset: 9,
    description: `${MARK} Fictional cheque dishonour complaint.`,
  },
  {
    key: 'family',
    client: 'meera',
    court: 'family',
    caseTitle: `${MARK} Meera Ramesh vs. Ramesh Kumar`,
    caseNumber: 'TEST/FC/2026/003',
    caseType: 'Family Court Case',
    status: 'ACTIVE',
    feeStatus: 'RECEIVED',
    priority: 'HIGH',
    nextHearingOffset: 5,
    description: `${MARK} Fictional family court matter.`,
  },
  {
    key: 'maintenance',
    client: 'meera',
    court: 'family',
    caseTitle: `${MARK} Meera Ramesh - Maintenance Petition`,
    caseNumber: 'TEST/MC/2026/004',
    caseType: 'Maintenance Case',
    status: 'ACTIVE',
    feeStatus: 'PENDING',
    priority: 'MEDIUM',
    nextHearingOffset: 14,
    description: `${MARK} Fictional maintenance petition.`,
  },
  {
    key: 'property',
    client: 'suresh',
    court: 'city',
    caseTitle: `${MARK} Suresh Babu vs. Lakshmi Ammal`,
    caseNumber: 'TEST/OS/2026/005',
    caseType: 'Property Dispute',
    status: 'ON_HOLD',
    feeStatus: 'PENDING',
    priority: 'HIGH',
    nextHearingOffset: 21,
    description: `${MARK} Fictional property partition dispute.`,
  },
  {
    key: 'writ',
    client: 'suresh',
    court: 'high',
    caseTitle: `${MARK} Suresh Babu vs. State of Tamil Nadu`,
    caseNumber: 'TEST/WP/2026/006',
    caseType: 'Writ Petition',
    status: 'PENDING',
    feeStatus: 'RECEIVED',
    priority: 'URGENT',
    nextHearingOffset: 2,
    description: `${MARK} Fictional writ petition.`,
  },
  {
    key: 'motor',
    client: 'fathima',
    court: 'city',
    caseTitle: `${MARK} Fathima Noor vs. National Test Insurance`,
    caseNumber: 'TEST/MCOP/2026/007',
    caseType: 'Motor Accident Claim',
    status: 'ACTIVE',
    feeStatus: 'RECEIVED',
    priority: 'MEDIUM',
    nextHearingOffset: 11,
    description: `${MARK} Fictional motor accident compensation claim.`,
  },
  {
    key: 'consumer',
    client: 'karthik',
    court: 'city',
    caseTitle: `${MARK} Karthik Selvam vs. Sample Electronics`,
    caseNumber: 'TEST/CC/2026/008',
    caseType: 'Consumer Complaint',
    status: 'DISPOSED',
    feeStatus: 'RECEIVED',
    priority: 'LOW',
    nextHearingOffset: null,
    description: `${MARK} Fictional consumer complaint, disposed for testing.`,
  },
  {
    key: 'bail',
    client: 'lakshmi',
    court: 'mm',
    caseTitle: `${MARK} State vs. Lakshmi Devi (Bail)`,
    caseNumber: 'TEST/BA/2026/009',
    caseType: 'Bail Application',
    status: 'ACTIVE',
    feeStatus: 'PENDING',
    priority: 'URGENT',
    nextHearingOffset: 1,
    description: `${MARK} Fictional bail application.`,
  },
  {
    key: 'criminal',
    client: 'vivek',
    court: 'mm',
    caseTitle: `${MARK} State vs. Vivek Anand`,
    caseNumber: 'TEST/CRL/2026/010',
    caseType: 'Criminal Case',
    status: 'ACTIVE',
    feeStatus: 'RECEIVED',
    priority: 'HIGH',
    nextHearingOffset: 7,
    description: `${MARK} Fictional criminal trial.`,
  },
];

const TASKS = [
  {
    title: `${MARK} Draft civil suit written statement`,
    client: 'arjun',
    case: 'civil',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    dueOffset: 2,
    reminderOffset: 1,
  },
  {
    title: `${MARK} Collect cheque return memo`,
    client: 'arjun',
    case: 'cheque',
    status: 'PENDING',
    priority: 'MEDIUM',
    dueOffset: -2,
    reminderOffset: -3,
  },
  {
    title: `${MARK} Prepare maintenance income affidavit`,
    client: 'meera',
    case: 'maintenance',
    status: 'PENDING',
    priority: 'HIGH',
    dueOffset: 4,
    reminderOffset: 2,
  },
  {
    title: `${MARK} Property document index review`,
    client: 'suresh',
    case: 'property',
    status: 'PENDING',
    priority: 'MEDIUM',
    dueOffset: 8,
    reminderOffset: 6,
  },
  {
    title: `${MARK} File writ counter affidavit`,
    client: 'suresh',
    case: 'writ',
    status: 'IN_PROGRESS',
    priority: 'URGENT',
    dueOffset: 1,
    reminderOffset: 0,
  },
  {
    title: `${MARK} Motor claim medical records follow-up`,
    client: 'fathima',
    case: 'motor',
    status: 'PENDING',
    priority: 'LOW',
    dueOffset: 12,
    reminderOffset: null,
  },
  {
    title: `${MARK} Client callback: bail conditions`,
    client: 'lakshmi',
    case: 'bail',
    status: 'COMPLETED',
    priority: 'URGENT',
    dueOffset: -1,
    reminderOffset: null,
  },
  {
    title: `${MARK} Office filing review (client only)`,
    client: 'priya',
    case: null,
    status: 'PENDING',
    priority: 'LOW',
    dueOffset: 6,
    reminderOffset: 5,
  },
];

(async () => {
  const user = await prisma.user.findUnique({
    where: { email: TARGET_EMAIL },
    include: { advocateProfile: true },
  });
  if (!user || !user.advocateProfile) {
    refuse(
      `No advocate profile for ${TARGET_EMAIL}. Run "node scripts/tests/admin-rbac-test-fixtures.cjs" first (with PHASE3_TEST_PASSWORD) or set PHASE6_TEST_EMAIL to an existing disposable advocate.`,
    );
  }
  if (user.role !== 'ADVOCATE') {
    refuse(`${TARGET_EMAIL} is not an ADVOCATE account.`);
  }
  const advocateId = user.advocateProfile.id;

  const existing = await prisma.client.count({
    where: { advocateId, name: { startsWith: MARK } },
  });
  if (existing > 0) {
    refuse(
      `${existing} marked test client(s) already exist for this advocate. Run "npm run cleanup:phase6-test-data" before seeding again.`,
    );
  }

  let category = await prisma.courtCategory.findFirst({
    where: { advocateId, isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  if (!category) {
    category = await prisma.courtCategory.create({
      data: {
        advocateId,
        name: `${MARK} Test Courts`,
        sortOrder: 999,
        isDefault: false,
        isActive: true,
      },
    });
  }

  const courtIds = {};
  for (const court of COURTS) {
    const row = await prisma.court.create({
      data: {
        advocateId,
        categoryId: category.id,
        name: court.name,
        location: court.location,
        district: court.district,
        state: 'Tamil Nadu',
        isActive: true,
      },
    });
    courtIds[court.key] = row.id;
  }

  const clientIds = {};
  for (const client of CLIENTS) {
    const row = await prisma.client.create({
      data: {
        advocateId,
        name: client.name,
        phone: client.phone,
        email: client.email,
        address: client.address,
        notes: client.notes,
        feeStatus: client.feeStatus,
      },
    });
    clientIds[client.key] = row.id;
  }

  const caseIds = {};
  for (const matter of CASES) {
    const nextHearingDate =
      matter.nextHearingOffset === null ? null : at(matter.nextHearingOffset, 10, 30);
    const titleParts = matter.caseTitle.replace(MARK, '').split(' vs. ');
    const row = await prisma.case.create({
      data: {
        advocateId,
        courtId: courtIds[matter.court],
        caseTitle: matter.caseTitle,
        caseNumber: matter.caseNumber,
        caseType: matter.caseType,
        petitionerName: (titleParts[0] || 'Test Petitioner').trim(),
        respondentName: (titleParts[1] || 'Test Respondent').trim(),
        status: matter.status,
        priority: matter.priority,
        feeStatus: matter.feeStatus,
        description: matter.description,
        notes: `${MARK} Synthetic record created for Phase 6 verification.`,
        nextHearingDate,
      },
    });
    caseIds[matter.key] = row.id;
    await prisma.clientCase.create({
      data: { clientId: clientIds[matter.client], caseId: row.id, isPrimary: true },
    });
    if (nextHearingDate) {
      const hearing = await prisma.hearing.create({
        data: {
          caseId: row.id,
          hearingDate: nextHearingDate,
          hearingType: 'ARGUMENTS',
          purpose: `${MARK} Fictional hearing purpose`,
          notes: `${MARK} Synthetic hearing.`,
        },
      });
      await prisma.calendarEvent.create({
        data: {
          advocateId,
          title: `${MARK} Hearing: ${matter.caseTitle}`,
          description: `${MARK} Synthetic hearing calendar entry.`,
          startDate: nextHearingDate,
          endDate: new Date(nextHearingDate.getTime() + 60 * 60 * 1000),
          allDay: false,
          eventType: 'HEARING',
          caseId: row.id,
          hearingId: hearing.id,
        },
      });
    }
  }

  for (const [index, task] of TASKS.entries()) {
    const dueDate = at(task.dueOffset, 17, 0);
    const reminderAt = task.reminderOffset === null ? null : at(task.reminderOffset, 9, 0);
    const row = await prisma.task.create({
      data: {
        advocateId,
        caseId: task.case ? caseIds[task.case] : null,
        clientId: clientIds[task.client],
        title: task.title,
        description: `${MARK} Synthetic task for Phase 6 verification.`,
        status: task.status,
        priority: task.priority,
        dueDate,
        dueTime: '17:00',
        reminderAt,
        completedAt: task.status === 'COMPLETED' ? new Date() : null,
      },
    });
    if (reminderAt) {
      await prisma.reminder.create({
        data: {
          advocateId,
          taskId: row.id,
          title: `${MARK} Task reminder`,
          message: `${MARK} ${task.title}`,
          scheduledAt: reminderAt,
          channels: 'IN_APP',
        },
      });
    }
    if (index === 0) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          type: 'TASK_REMINDER',
          title: `${MARK} Upcoming task`,
          message: `${MARK} ${task.title}`,
          data: JSON.stringify({ testData: true, taskId: row.id }),
          dedupeKey: `test-data:task-reminder:${row.id}`,
        },
      });
    }
  }

  const summary = {
    advocate: TARGET_EMAIL,
    clients: CLIENTS.length,
    courts: COURTS.length,
    cases: CASES.length,
    tasks: TASKS.length,
    note: 'All records are marked [TEST DATA] and are safe to remove with npm run cleanup:phase6-test-data.',
  };
  console.log(JSON.stringify(summary, null, 2));
})().finally(() => prisma.$disconnect());
