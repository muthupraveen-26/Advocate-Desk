import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  endOfPracticeDay,
  parsePracticeDate,
  practiceDateKey,
  startOfPracticeDay,
} from '../../common/timezone';

/**
 * Calendar events are derived from the source records (Task due/reminder and
 * Case nextHearingDate) instead of being copied into a second table. This is
 * what prevents duplicate hearing/task events when a case or task is edited.
 * CalendarEvent remains for genuinely manual entries only.
 */
@Injectable()
export class CalendarService {
  constructor(private prisma: PrismaService) {}

  async findAll(advocateId: string, params: any = {}) {
    const { eventType } = params;
    const from = parsePracticeDate(params.from) || startOfPracticeDay();
    const to = parsePracticeDate(params.to) || endOfPracticeDay();
    const range = { gte: from, lte: new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1) };

    const [tasks, cases, manual] = await Promise.all([
      eventType && !['TASK', 'REMINDER'].includes(eventType)
        ? Promise.resolve([])
        : this.prisma.task.findMany({
            where: {
              advocateId,
              deletedAt: null,
              OR: [{ dueDate: range }, { reminderAt: range }],
            },
            include: {
              case: { select: { id: true, caseNumber: true, caseTitle: true } },
              client: { select: { id: true, name: true } },
            },
            orderBy: { dueDate: 'asc' },
          }),
      eventType && eventType !== 'HEARING'
        ? Promise.resolve([])
        : this.prisma.case.findMany({
            where: { advocateId, deletedAt: null, nextHearingDate: range },
            include: {
              clientCases: { include: { client: { select: { id: true, name: true } } } },
              court: { select: { id: true, name: true } },
            },
            orderBy: { nextHearingDate: 'asc' },
          }),
      this.prisma.calendarEvent.findMany({
        where: {
          advocateId,
          startDate: range,
          eventType: { notIn: ['TASK', 'HEARING'] },
        },
        orderBy: { startDate: 'asc' },
      }),
    ]);

    const events: any[] = [];

    for (const task of tasks) {
      if (task.dueDate) {
        events.push({
          id: `task:${task.id}`,
          title: task.title,
          description: task.description,
          startDate: task.dueDate,
          allDay: !task.dueTime,
          eventType: 'TASK',
          source: 'TASK',
          taskId: task.id,
          caseId: task.caseId,
          clientId: task.clientId,
          clientName: task.client?.name || null,
          caseLabel: task.case ? `${task.case.caseNumber} — ${task.case.caseTitle}` : null,
          status: task.status,
          priority: task.priority,
        });
      }
      if (task.reminderAt) {
        events.push({
          id: `reminder:${task.id}:${task.reminderAt.getTime()}`,
          title: `Reminder — ${task.title}`,
          description: task.description,
          startDate: task.reminderAt,
          allDay: false,
          eventType: 'REMINDER',
          source: 'REMINDER',
          taskId: task.id,
          caseId: task.caseId,
          clientId: task.clientId,
          clientName: task.client?.name || null,
          caseLabel: task.case ? `${task.case.caseNumber} — ${task.case.caseTitle}` : null,
          status: task.status,
          priority: task.priority,
        });
      }
    }

    for (const caseRow of cases) {
      if (!caseRow.nextHearingDate) continue;
      events.push({
        id: `hearing:${caseRow.id}:${practiceDateKey(caseRow.nextHearingDate)}`,
        title: `Hearing — ${caseRow.caseNumber}`,
        description: caseRow.caseTitle,
        startDate: caseRow.nextHearingDate,
        allDay: true,
        eventType: 'HEARING',
        source: 'CASE',
        caseId: caseRow.id,
        clientId: caseRow.clientCases?.[0]?.clientId || null,
        clientName: caseRow.clientCases?.[0]?.client?.name || null,
        caseLabel: `${caseRow.caseNumber} — ${caseRow.caseTitle}`,
        courtName: caseRow.court?.name || null,
      });
    }

    for (const item of manual) {
      events.push({ ...item, source: 'MANUAL' });
    }

    return events.sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
    );
  }

  async create(advocateId: string, dto: any) {
    await this.verifyLinks(advocateId, dto.caseId, dto.taskId);
    const startDate = parsePracticeDate(dto.startDate);
    if (!startDate) throw new ForbiddenException('A valid start date is required');
    return this.prisma.calendarEvent.create({
      data: {
        advocateId,
        title: dto.title || 'Calendar event',
        description: dto.description,
        startDate,
        endDate: parsePracticeDate(dto.endDate),
        allDay: dto.allDay || false,
        eventType: dto.eventType || 'OTHER',
        color: dto.color,
        caseId: dto.caseId || null,
        taskId: dto.taskId || null,
        hearingId: dto.hearingId || null,
      },
    });
  }

  async update(advocateId: string, id: string, dto: any) {
    await this.verifyLinks(advocateId, dto.caseId, dto.taskId);
    const data: any = {};
    for (const key of ['title', 'description', 'allDay', 'eventType', 'color', 'caseId', 'taskId']) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    if (dto.startDate !== undefined) data.startDate = parsePracticeDate(dto.startDate);
    if (dto.endDate !== undefined) data.endDate = parsePracticeDate(dto.endDate);
    return this.prisma.calendarEvent.updateMany({ where: { id, advocateId }, data });
  }

  async remove(advocateId: string, id: string) {
    return this.prisma.calendarEvent.deleteMany({ where: { id, advocateId } });
  }

  private async verifyLinks(advocateId: string, caseId?: string, taskId?: string) {
    if (caseId) {
      const found = await this.prisma.case.findFirst({
        where: { id: caseId, advocateId, deletedAt: null },
      });
      if (!found) throw new ForbiddenException('Case not found');
    }
    if (taskId) {
      const found = await this.prisma.task.findFirst({
        where: { id: taskId, advocateId, deletedAt: null },
      });
      if (!found) throw new ForbiddenException('Task not found');
    }
  }
}
