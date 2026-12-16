/**
 * Backfill permanent Advocate IDs (ADV-000001) for existing profiles.
 *
 * Safe to run repeatedly:
 *  - Only profiles with a NULL/empty advocateCode are updated.
 *  - The counter is seeded from the highest existing code first.
 *  - The unique index on advocate_profiles.advocateCode is the final guard.
 *
 * Usage: node scripts/backfill-advocate-codes.cjs
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const COUNTER = 'advocate_code';

function format(value) {
  const safe = Math.max(1, Math.trunc(Number(value) || 0));
  return `ADV-${String(safe).padStart(6, '0')}`;
}

async function nextCode() {
  const row = await prisma.$transaction(async (tx) => {
    await tx.appCounter.upsert({
      where: { key: COUNTER },
      create: { key: COUNTER, value: 1 },
      update: { value: { increment: 1 } },
    });
    return tx.appCounter.findUnique({ where: { key: COUNTER } });
  });
  return format(row?.value);
}

async function main() {
  const existing = await prisma.advocateProfile.findMany({
    where: { advocateCode: { not: null } },
    select: { advocateCode: true },
  });
  let max = 0;
  for (const row of existing) {
    const match = /^ADV-(\d+)$/.exec(String(row.advocateCode || ''));
    if (match) max = Math.max(max, Number(match[1]));
  }
  await prisma.appCounter.upsert({
    where: { key: COUNTER },
    create: { key: COUNTER, value: max },
    update: { value: max },
  });
  console.log(`Counter seeded at ${max}.`);

  const pending = await prisma.advocateProfile.findMany({
    where: { OR: [{ advocateCode: null }, { advocateCode: '' }] },
    select: { id: true, name: true },
    orderBy: { createdAt: 'asc' },
  });
  console.log(`Profiles needing an Advocate ID: ${pending.length}`);

  let assigned = 0;
  for (const profile of pending) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = await nextCode();
      try {
        const result = await prisma.advocateProfile.updateMany({
          where: {
            id: profile.id,
            OR: [{ advocateCode: null }, { advocateCode: '' }],
          },
          data: { advocateCode: code },
        });
        if (result.count > 0) {
          assigned += 1;
          console.log(`  ${profile.name}: ${code}`);
        }
        break;
      } catch (error) {
        // Unique collision: try the next counter value.
        if (error?.code !== 'P2002') throw error;
      }
    }
  }

  const [total, without] = await Promise.all([
    prisma.advocateProfile.count(),
    prisma.advocateProfile.count({
      where: { OR: [{ advocateCode: null }, { advocateCode: '' }] },
    }),
  ]);
  console.log(`Assigned ${assigned} new Advocate ID(s). ${total - without}/${total} profiles now have one.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
