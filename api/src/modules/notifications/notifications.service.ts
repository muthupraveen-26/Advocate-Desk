import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Create an in-app notification. `dedupeKey` makes the write idempotent:
   * the reminder worker can run twice (restart, overlapping cron) without
   * producing a duplicate notification.
   */
  async create(
    userId: string,
    data: { type: any; title: string; message: string; data?: any; dedupeKey?: string },
  ) {
    const { dedupeKey, ...rest } = data;
    if (dedupeKey) {
      const existing = await this.prisma.notification.findUnique({ where: { dedupeKey } });
      if (existing) return existing;
    }
    try {
      return await this.prisma.notification.create({
        data: {
          userId,
          ...rest,
          data: rest.data ? JSON.stringify(rest.data) : null,
          dedupeKey: dedupeKey || null,
        },
      });
    } catch (err: any) {
      // P2002 = unique constraint. A concurrent worker already wrote it.
      if (err?.code === 'P2002' && dedupeKey) {
        return this.prisma.notification.findUnique({ where: { dedupeKey } });
      }
      throw err;
    }
  }

  async findAll(userId: string, page = 1, limit = 30) {
    const take = Math.min(100, Math.max(1, Number(limit) || 30));
    const skip = (Math.max(1, Number(page) || 1) - 1) * take;
    const [data, total, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);
    return {
      data: data.map((n) => ({
        ...n,
        data: n.data ? this.safeJson(n.data) : null,
      })),
      meta: { total, unread, page: Number(page) || 1, totalPages: Math.ceil(total / take) },
    };
  }

  async getUnreadCount(userId: string) {
    return { count: await this.prisma.notification.count({ where: { userId, isRead: false } }) };
  }

  async markRead(userId: string, id: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  private safeJson(value: string) {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
}
