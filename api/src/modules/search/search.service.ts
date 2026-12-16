import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async globalSearch(advocateId: string, query: string) {
    if (!query || query.trim().length < 2) return { cases: [], clients: [], documents: [], tasks: [], hearings: [] };
    const q = query.trim();

    // SQLite uses case-sensitive contains by default — wrap with LIKE via contains (Prisma handles this)
    const [cases, clients, documents, tasks, hearings] = await Promise.all([
      this.prisma.case.findMany({
        where: {
          advocateId, deletedAt: null,
          OR: [
            { caseTitle: { contains: q } },
            { caseNumber: { contains: q } },
            { petitionerName: { contains: q } },
            { respondentName: { contains: q } },
            { cnrNumber: { contains: q } },
          ],
        },
        select: { id: true, caseNumber: true, caseTitle: true, status: true, caseType: true },
        take: 10,
      }),
      this.prisma.client.findMany({
        where: {
          advocateId, deletedAt: null,
          OR: [
            { name: { contains: q } },
            { phone: { contains: q } },
            { email: { contains: q } },
          ],
        },
        select: { id: true, name: true, phone: true, email: true },
        take: 10,
      }),
      this.prisma.document.findMany({
        where: { advocateId, deletedAt: null, name: { contains: q } },
        select: { id: true, name: true, type: true, mimeType: true, caseId: true },
        take: 10,
      }),
      this.prisma.task.findMany({
        where: { advocateId, deletedAt: null, title: { contains: q } },
        select: { id: true, title: true, status: true, dueDate: true },
        take: 10,
      }),
      this.prisma.hearing.findMany({
        where: {
          case: { advocateId },
          OR: [
            { purpose: { contains: q } },
            { proceedings: { contains: q } },
          ],
        },
        select: {
          id: true, hearingDate: true, purpose: true,
          case: { select: { id: true, caseNumber: true, caseTitle: true } },
        },
        take: 10,
      }),
    ]);

    const total = cases.length + clients.length + documents.length + tasks.length + hearings.length;
    return { cases, clients, documents, tasks, hearings, total, query: q };
  }
}

