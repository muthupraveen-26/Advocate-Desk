try { require('dotenv').config(); } catch {}
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./prisma/dev.db';
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const reminderId = process.argv[2];

async function main() {
  const r = await prisma.reminder.findUnique({ where: { id: reminderId } });
  if (!r) throw new Error('reminder not found');
  const n = await prisma.notification.findUnique({ where: { dedupeKey: `reminder:${r.id}` } });
  const logs = await prisma.reminderLog.findMany({ where: { reminderId: r.id } });
  console.log(JSON.stringify({
    firedAt: r.firedAt,
    isCancelled: r.isCancelled,
    notificationId: n && n.id,
    notificationTitle: n && n.title,
    logs: logs.length,
    channels: logs.map((l) => l.channel),
  }, null, 2));
}

main().finally(() => prisma.$disconnect());
