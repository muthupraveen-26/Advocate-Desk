import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  addPracticeDays,
  endOfPracticeDay,
  isTaskOverdue,
  parsePracticeDate,
  practiceTimeKey,
  startOfPracticeDay,
} from '../../common/timezone';

const STATUSES = new Set(['PENDING', 'IN_PROGRESS', 'COMPLETED']);
const PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: any) {
    const title = String(dto.title || '').trim();
    if (!title) throw new BadRequestException('Task title is required');

    const status = STATUSES.has(dto.status) ? dto.status : 'PENDING';
    const priority = PRIORITIES.has(dto.priority) ? dto.priority : 'MEDIUM';
    const link = await this.resolveLinks(advocateId, dto.caseId, dto.clientId);
    const dueDate = parsePracticeDate(dto.dueDate);
    const reminderAt = parsePracticeDate(dto.reminderAt);

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          advocateId,
          caseId: link.caseId,
          clientId: link.clientId,
          title,
          description: dto.description || null,
          status,
          priority,
          dueDate,
          dueTime: dto.dueTime || null,
          reminderAt,
          assignedTo: dto.assignedTo || null,
          completedAt: status === 'COMPLETED' ? new Date() : null,
        },
      });

      if (reminderAt && status !== 'COMPLETED') {
        await tx.reminder.create({
          data: {
            advocateId,
            taskId: created.id,
            title: 'Task reminder',
            message: created.title,
            scheduledAt: reminderAt,
            channels: 'IN_APP,BROWSER',
          },
        });
      }
      return created;
    });

    return this.findOne(advocateId, task.id);
  }

  async findAll(advocateId: string, params: any = {}) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const { status, caseId, clientId, priority, search, filter } = params;
    const today = startOfPracticeDay();
    const endToday = endOfPracticeDay();

    const where: any = { advocateId, deletedAt: null };
    if (status) where.status = status;
    if (caseId) where.caseId = caseId;
    if (clientId) where.clientId = clientId;
    if (priority) where.priority = priority;
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
        { case: { caseNumber: { contains: search } } },
        { client: { name: { contains: search } } },
      ];
    }
    if (filter === 'today') {
      where.dueDate = { gte: today, lt: addPracticeDays(today, 1) };
    } else if (filter === 'overdue') {
      // Overdue means: an earlier day, or today after its scheduled time.
      // Untimed tasks stay current for the whole due day.
      where.AND = [
        { status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        {
          OR: [
            { dueDate: { lt: today } },
            {
              dueDate: { gte: today, lt: endToday },
              // Timed tasks only; empty/null dueTime means "any time today".
              dueTime: { gt: '', lte: practiceTimeKey(new Date()) },
            },
          ],
        },
      ];
    } else if (filter === 'upcoming') {
      where.dueDate = { gte: addPracticeDays(today, 1) };
      where.status = { notIn: ['COMPLETED', 'CANCELLED'] };
    } else if (filter === 'completed') {
      where.status = 'COMPLETED';
    }
    if (params.from || params.to) {
      where.dueDate = {
        ...(where.dueDate || {}),
        ...(params.from && { gte: parsePracticeDate(params.from) }),
        ...(params.to && { lte: parsePracticeDate(params.to) }),
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: {
          case: { select: { id: true, caseNumber: true, caseTitle: true } },
          client: { select: { id: true, name: true, phone: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    const now = new Date();
    const data = rows.map((task) => {
      const isOverdue = isTaskOverdue(task, now);
      return { ...task, isOverdue, effectiveStatus: isOverdue ? 'OVERDUE' : task.status };
    });

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(advocateId: string, id: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, advocateId, deletedAt: null },
      include: {
        case: { select: { id: true, caseNumber: true, caseTitle: true, clientCases: { include: { client: { select: { id: true, name: true } } } } } },
        client: { select: { id: true, name: true, phone: true } },
        reminders: { where: { isCancelled: false }, orderBy: { scheduledAt: 'asc' } },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    const isOverdue = isTaskOverdue(task);
    return { ...task, isOverdue, effectiveStatus: isOverdue ? 'OVERDUE' : task.status };
  }

  async update(advocateId: string, id: string, dto: any) {
    const existing = await this.prisma.task.findFirst({
      where: { id, advocateId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Task not found');

    if (dto.status !== undefined && !STATUSES.has(dto.status)) {
      throw new BadRequestException('Task status must be PENDING, IN_PROGRESS or COMPLETED');
    }
    if (dto.priority !== undefined && !PRIORITIES.has(dto.priority)) {
      throw new BadRequestException('Unsupported task priority');
    }

    const link =
      dto.caseId !== undefined || dto.clientId !== undefined
        ? await this.resolveLinks(
            advocateId,
            dto.caseId !== undefined ? dto.caseId : existing.caseId,
            dto.clientId !== undefined ? dto.clientId : existing.clientId,
          )
        : { caseId: existing.caseId, clientId: existing.clientId };

    const data: any = {};
    for (const key of ['title', 'description', 'assignedTo']) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    if (dto.dueTime !== undefined) data.dueTime = dto.dueTime ? String(dto.dueTime) : null;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.caseId !== undefined) data.caseId = link.caseId;
    if (dto.clientId !== undefined) data.clientId = link.clientId;
    if (dto.dueDate !== undefined) data.dueDate = parsePracticeDate(dto.dueDate);
    if (dto.status !== undefined) {
      data.status = dto.status;
      data.completedAt = dto.status === 'COMPLETED' ? new Date() : null;
    }

    let reminderAt: Date | null | undefined = undefined;
    if (dto.reminderAt !== undefined) {
      reminderAt = parsePracticeDate(dto.reminderAt);
      data.reminderAt = reminderAt;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id }, data });

      const reminderExplicit = reminderAt !== undefined;
      const shouldRescheduleReminder = reminderExplicit || dto.status !== undefined;
      if (shouldRescheduleReminder) {
        await tx.reminder.updateMany({
          where: { taskId: id, isCancelled: false },
          data: { isCancelled: true },
        });
        const finalReminderAt =
          reminderExplicit ? reminderAt : existing.reminderAt;
        const finalStatus = dto.status !== undefined ? dto.status : existing.status;
        // Do not resurrect a reminder that already fired just because the
        // status changed (for example, completing then reopening a task).
        const canQueue =
          reminderExplicit || (finalReminderAt ? finalReminderAt.getTime() > Date.now() : false);
        if (finalReminderAt && canQueue && finalStatus !== 'COMPLETED' && finalStatus !== 'CANCELLED') {
          await tx.reminder.create({
            data: {
              advocateId,
              taskId: id,
              title: 'Task reminder',
              message: data.title || existing.title,
              scheduledAt: finalReminderAt,
              channels: 'IN_APP,BROWSER',
            },
          });
        }
      }
    });

    return this.findOne(advocateId, id);
  }

  async complete(advocateId: string, id: string) {
    return this.update(advocateId, id, { status: 'COMPLETED' });
  }

  async reopen(advocateId: string, id: string) {
    return this.update(advocateId, id, { status: 'PENDING' });
  }

  async remove(advocateId: string, id: string) {
    const existing = await this.prisma.task.findFirst({
      where: { id, advocateId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Task not found');

    return this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.reminder.updateMany({
        where: { taskId: id, isCancelled: false },
        data: { isCancelled: true },
      });
      return { success: true };
    });
  }

  /**
   * Reject a case/client from another advocate and keep the optional task link
   * consistent: when a case is chosen its primary client is used automatically.
   */
  private async resolveLinks(advocateId: string, caseId?: string | null, clientId?: string | null) {
    let resolvedCaseId = caseId || null;
    let resolvedClientId = clientId || null;

    let caseRow: any = null;
    if (resolvedCaseId) {
      caseRow = await this.prisma.case.findFirst({
        where: { id: resolvedCaseId, advocateId, deletedAt: null },
        include: { clientCases: { orderBy: { isPrimary: 'desc' } } },
      });
      if (!caseRow) throw new ForbiddenException('Selected case does not belong to your practice');
      if (!resolvedClientId) {
        resolvedClientId = caseRow.clientCases[0]?.clientId || null;
      }
    }

    if (resolvedClientId) {
      const client = await this.prisma.client.findFirst({
        where: { id: resolvedClientId, advocateId, deletedAt: null },
      });
      if (!client) throw new ForbiddenException('Selected client does not belong to your practice');
      if (caseRow) {
        const linked = caseRow.clientCases.some((cc: any) => cc.clientId === resolvedClientId);
        if (!linked) {
          throw new BadRequestException('The selected case does not belong to the selected client');
        }
      }
    }

    return { caseId: resolvedCaseId, clientId: resolvedClientId };
  }
}
