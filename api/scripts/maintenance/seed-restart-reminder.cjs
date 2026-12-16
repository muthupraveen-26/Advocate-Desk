/**
 * Restart-durability check: seed an overdue, un-fired reminder directly while
 * the API is stopped, so startup catch-up has to process it after restart.
 */
try { require('dotenv').config(); } catch {}
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./prisma/dev.db';
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.findUnique({ where: { email: 'phase3-advocate@example.test' } });
  if (!user) throw new Error('test advocate missing');
  const profile = await prisma.advocateProfile.findUnique({ where: { userId: user.id } });
  if (!profile) throw new Error('advocate profile missing');

  const marker = `restart-check-${Date.now()}`;
  const task = await prisma.task.create({
    data: {
      advocateId: profile.id,
      title: marker,
      status: 'PENDING',
      priority: 'HIGH',
      dueDate: new Date(Date.now() - 60_000),
    },
  });
  const reminder = await prisma.reminder.create({
    data: {
      advocateId: profile.id,
      taskId: task.id,
      title: 'Task reminder',
      message: marker,
      scheduledAt: new Date(Date.now() - 60_000),
      channels: 'IN_APP,BROWSER',
    },
  });
  console.log(JSON.stringify({ marker, taskId: task.id, reminderId: reminder.id, userId: user.id }));
}

main().finally(() => prisma.$disconnect());
