import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  addPracticeDays,
  endOfPracticeDay,
  parsePracticeDate,
  practiceDateKey,
  practiceTaskDueAt,
  startOfPracticeDay,
} from '../../common/timezone';

/**
 * Durable reminder processing.
 *
 * The previous implementation used only setTimeout(), so every reminder was
 * lost on a server restart. Reminders now live in the database and a cron
 * worker claims due rows atomically. A unique ReminderLog row plus a unique
 * Notification.dedupeKey make delivery idempotent even if two workers overlap.
 */
@Injectable()
export class RemindersService implements OnModuleInit {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  async onModuleInit() {
    // Catch up on reminders missed while the API was down.
    await this.safeRun('startup reminder catch-up', () => this.processDue());
  }

  async create(advocateId: string, dto: any) {
    const scheduledAt = parsePracticeDate(dto.scheduledAt);
    if (!scheduledAt) {
      return { message: 'A valid reminder date and time is required' };
    }
    if (dto.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: dto.taskId, advocateId, deletedAt: null },
      });
      if (!task) return { message: 'Task not found' };
    }

    return this.prisma.reminder.create({
      data: {
        advocateId,
        taskId: dto.taskId || null,
        title: dto.title || 'Reminder',
        message: dto.message || '',
        scheduledAt,
        channels: Array.isArray(dto.channels) ? dto.channels.join(',') : dto.channels || 'IN_APP',
      },
    });
  }

  async findAll(advocateId: string) {
    return this.prisma.reminder.findMany({
      where: { advocateId, isCancelled: false },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  async cancel(advocateId: string, id: string) {
    return this.prisma.reminder.updateMany({
      where: { id, advocateId },
      data: { isCancelled: true },
    });
  }

  async cancelByTaskId(advocateId: string, taskId: string) {
    return this.prisma.reminder.updateMany({
      where: { taskId, advocateId, isCancelled: false },
      data: { isCancelled: true },
    });
  }

  /** Every minute: claim and deliver due task reminders. */
  @Cron(CronExpression.EVERY_MINUTE)
  async processDue() {
    const due = await this.prisma.reminder.findMany({
      where: { isCancelled: false, firedAt: null, scheduledAt: { lte: new Date() } },
      include: { advocate: { select: { userId: true } }, task: true },
      orderBy: { scheduledAt: 'asc' },
      take: 100,
    });

    for (const reminder of due) {
      try {
        // If the task was completed or deleted after the reminder was queued,
        // retire the reminder without notifying.
        if (reminder.task) {
          if (reminder.task.deletedAt || reminder.task.status === 'COMPLETED') {
            await this.prisma.reminder.update({
              where: { id: reminder.id },
              data: { isCancelled: true },
            });
            continue;
          }
        }

        const claimed = await this.prisma.reminder.updateMany({
          where: { id: reminder.id, firedAt: null, isCancelled: false },
          data: { firedAt: new Date() },
        });
        if (claimed.count === 0) continue; // another worker won the race

        await this.notificationsService.create(reminder.advocate.userId, {
          type: 'TASK_REMINDER',
          title: 'Task reminder',
          message: reminder.message || reminder.title,
          data: { reminderId: reminder.id, taskId: reminder.taskId },
          dedupeKey: `reminder:${reminder.id}`,
        });

        await this.prisma.reminderLog.upsert({
          where: { reminderId_channel: { reminderId: reminder.id, channel: 'IN_APP' } },
          create: {
            reminderId: reminder.id,
            channel: 'IN_APP',
            status: 'SENT',
            sentAt: new Date(),
          },
          update: { status: 'SENT', sentAt: new Date(), error: null },
        });
      } catch (err: any) {
        this.logger.error(`Reminder ${reminder.id} failed: ${err?.message || err}`);
        await this.prisma.reminderLog
          .upsert({
            where: { reminderId_channel: { reminderId: reminder.id, channel: 'IN_APP' } },
            create: {
              reminderId: reminder.id,
              channel: 'IN_APP',
              status: 'FAILED',
              error: String(err?.message || err).slice(0, 500),
            },
            update: { status: 'FAILED', error: String(err?.message || err).slice(0, 500) },
          })
          .catch(() => null);
      }
    }
  }

  /**
   * Every hour: one notification per case/date for hearings in the next
   * three practice days. Deduplication prevents re-notifying after an edit
   * that leaves the hearing date unchanged.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async processHearingNotifications() {
    await this.safeRun('hearing notifications', async () => {
      const from = startOfPracticeDay();
      const to = addPracticeDays(from, 3);
      const cases = await this.prisma.case.findMany({
        where: {
          deletedAt: null,
          nextHearingDate: { gte: from, lt: to },
        },
        select: {
          id: true,
          caseNumber: true,
          nextHearingDate: true,
          advocate: { select: { userId: true } },
        },
      });

      for (const caseRow of cases) {
        if (!caseRow.nextHearingDate) continue;
        const dateKey = practiceDateKey(caseRow.nextHearingDate);
        const dateLabel = caseRow.nextHearingDate.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        });
        await this.notificationsService.create(caseRow.advocate.userId, {
          type: 'HEARING',
          title: 'Upcoming court hearing',
          message: `A hearing is scheduled on ${dateLabel}. Open the case to view details.`,
          data: { caseId: caseRow.id, date: dateKey },
          dedupeKey: `hearing:${caseRow.id}:${dateKey}`,
        });
      }
    });
  }

  /** Every 10 minutes: due/overdue prompts for tasks without an explicit reminder. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async processTaskDueNotifications() {
    await this.safeRun('task due notifications', async () => {
      const end = endOfPracticeDay();
      const tasks = await this.prisma.task.findMany({
        where: {
          deletedAt: null,
          reminderAt: null,
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
          dueDate: { lte: end },
        },
        select: {
          id: true,
          title: true,
          dueDate: true,
          dueTime: true,
          advocate: { select: { userId: true } },
        },
        take: 200,
      });

      const now = new Date();
      const todayKey = practiceDateKey(now);
      for (const task of tasks) {
        if (!task.dueDate) continue;
        const dueAt = practiceTaskDueAt(task.dueDate, task.dueTime);
        const overdue = Boolean(dueAt && dueAt.getTime() < now.getTime());
        await this.notificationsService.create(task.advocate.userId, {
          type: overdue ? 'TASK_OVERDUE' : 'TASK_DUE',
          title: overdue ? 'Task overdue' : 'Task due today',
          message: overdue
            ? 'A task is overdue. Open Advocate Desk to review it.'
            : 'A task is due today. Open Advocate Desk to review it.',
          data: { taskId: task.id },
          dedupeKey: `${overdue ? 'task-overdue' : 'task-due'}:${task.id}:${todayKey}`,
        });
      }
    });
  }

  private async safeRun(label: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch (err: any) {
      this.logger.error(`${label} failed: ${err?.message || err}`);
    }
  }
}
