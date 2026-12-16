try { require('dotenv').config(); } catch {}
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./prisma/dev.db';
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const taskId = 'c62a3807-08e1-4cd1-b075-0240e57cfd63';
  const reminderId = 'ae924e59-7e5a-489a-adc3-f7f07340aea9';
  await prisma.reminderLog.deleteMany({ where: { reminderId } });
  await prisma.notification.deleteMany({ where: { dedupeKey: `reminder:${reminderId}` } });
  await prisma.reminder.deleteMany({ where: { id: reminderId } });
  await prisma.task.deleteMany({ where: { id: taskId } });
  console.log('cleaned restart-check rows');
}

main().finally(() => prisma.$disconnect());
