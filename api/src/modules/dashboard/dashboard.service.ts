import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { addPracticeDays, practiceTimeKey, startOfPracticeDay } from '../../common/timezone';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getUpcomingHearings(advocateId: string) {
    const today = startOfPracticeDay();
    const nextWeek = addPracticeDays(today, 14);
    return this.prisma.hearing.findMany({
      where: {
        case: { advocateId, deletedAt: null },
        hearingDate: { gte: today, lte: nextWeek },
      },
      include: {
        case: {
          select: {
            id: true, caseNumber: true, caseTitle: true, caseType: true,
            court: { select: { name: true, category: { select: { name: true } } } },
          },
        },
      },
      orderBy: { hearingDate: 'asc' },
      take: 10,
    });
  }

  async getTodayTasks(advocateId: string) {
    const today = startOfPracticeDay();
    const tomorrow = addPracticeDays(today, 1);
    return this.prisma.task.findMany({
      where: {
        advocateId, deletedAt: null,
        dueDate: { gte: today, lt: tomorrow },
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
      },
      include: {
        case: { select: { id: true, caseNumber: true } },
        client: { select: { id: true, name: true } },
      },
      orderBy: { priority: 'desc' },
      take: 10,
    });
  }

  async getRecentCases(advocateId: string) {
    return this.prisma.case.findMany({
      where: { advocateId, deletedAt: null },
      select: {
        id: true, caseNumber: true, caseTitle: true, caseType: true,
        status: true, nextHearingDate: true, updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 10,
    });
  }

  async getOverdueTasks(advocateId: string) {
    const today = startOfPracticeDay();
    const tomorrow = addPracticeDays(today, 1);
    return this.prisma.task.findMany({
      where: {
        advocateId, deletedAt: null,
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
        OR: [
          // Any task from an earlier day.
          { dueDate: { lt: today } },
          // Timed tasks due earlier today; untimed tasks stay current all day.
          {
            dueDate: { gte: today, lt: tomorrow },
            dueTime: { gt: '', lte: practiceTimeKey() },
          },
        ],
      },
      include: {
        case: { select: { id: true, caseNumber: true } },
        client: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 10,
    });
  }

  async getActivity(advocateId: string) {
    // Get userId from advocateProfile
    const profile = await this.prisma.advocateProfile.findUnique({
      where: { id: advocateId },
      select: { userId: true },
    });
    if (!profile) return [];
    return this.prisma.auditLog.findMany({
      where: { userId: profile.userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }
}

