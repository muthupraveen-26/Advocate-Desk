/**
 * Permanent, collision-resistant Advocate ID generation.
 *
 * The human-readable business identifier (ADV-000001) is backed by an atomic
 * counter row in `app_counters`. The counter is incremented inside a database
 * transaction, so concurrent registrations cannot receive the same number. A
 * unique constraint on `advocate_profiles.advocateCode` is the final safety net.
 *
 * The ID is assigned once and is never derived from the advocate's name, email
 * or mobile number; changing those fields never changes the ID.
 */

export const ADVOCATE_CODE_COUNTER = 'advocate_code';

export function formatAdvocateCode(value: number): string {
  const safe = Math.max(1, Math.trunc(Number(value) || 0));
  return `ADV-${String(safe).padStart(6, '0')}`;
}

/** Next unused code from the atomic counter. */
export async function nextAdvocateCode(prisma: any): Promise<string> {
  const row = await prisma.$transaction(async (tx: any) => {
    await tx.appCounter.upsert({
      where: { key: ADVOCATE_CODE_COUNTER },
      create: { key: ADVOCATE_CODE_COUNTER, value: 1 },
      update: { value: { increment: 1 } },
    });
    return tx.appCounter.findUnique({ where: { key: ADVOCATE_CODE_COUNTER } });
  });
  return formatAdvocateCode(Number(row?.value) || 1);
}

/**
 * Ensure an advocate profile has a permanent code. Safe to call repeatedly and
 * safe under concurrent requests: only a row with a NULL code is updated, and a
 * unique-constraint collision simply retries with the next counter value.
 */
export async function ensureAdvocateCode(prisma: any, advocateId: string): Promise<string | null> {
  const current = await prisma.advocateProfile.findUnique({
    where: { id: advocateId },
    select: { advocateCode: true },
  });
  if (!current) return null;
  if (current.advocateCode) return current.advocateCode;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = await nextAdvocateCode(prisma);
    try {
      const updated = await prisma.advocateProfile.updateMany({
        where: { id: advocateId, advocateCode: null },
        data: { advocateCode: code },
      });
      if (updated.count > 0) return code;
      // Another request assigned a code first.
      const latest = await prisma.advocateProfile.findUnique({
        where: { id: advocateId },
        select: { advocateCode: true },
      });
      return latest?.advocateCode || null;
    } catch (error: any) {
      // P2002 = unique collision; try the next counter value.
      if (error?.code !== 'P2002') throw error;
    }
  }
  return null;
}

/** Seed the counter from existing codes (used by the safe backfill script). */
export async function syncAdvocateCodeCounter(prisma: any): Promise<number> {
  const rows = await prisma.advocateProfile.findMany({
    where: { advocateCode: { not: null } },
    select: { advocateCode: true },
  });
  let max = 0;
  for (const row of rows) {
    const match = /^ADV-(\d+)$/.exec(String(row.advocateCode || ''));
    if (match) max = Math.max(max, Number(match[1]));
  }
  await prisma.appCounter.upsert({
    where: { key: ADVOCATE_CODE_COUNTER },
    create: { key: ADVOCATE_CODE_COUNTER, value: max },
    update: { value: max },
  });
  return max;
}