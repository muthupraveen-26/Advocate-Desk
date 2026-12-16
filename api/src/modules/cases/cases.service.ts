import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCaseDto } from './dto/create-case.dto';
import { UpdateCaseDto } from './dto/update-case.dto';
import {
  endOfPracticeDay,
  addPracticeDays,
  parsePracticeDate,
  startOfPracticeDay,
} from '../../common/timezone';

const FEE_STATUSES = new Set(['PENDING', 'RECEIVED']);
const CASE_STATUSES = new Set([
  'ACTIVE',
  'PENDING',
  'DISPOSED',
  'CLOSED',
  'ON_HOLD',
  'TRANSFERRED',
  'STAYED',
]);

@Injectable()
export class CasesService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: CreateCaseDto) {
    const clientIds = Array.from(new Set(dto.clientIds || []));
    if (clientIds.length === 0) {
      throw new BadRequestException('Select an existing client before saving a case');
    }
    const clients = await this.verifyClients(advocateId, clientIds);
    await this.verifyCourt(advocateId, dto.courtId);

    const primary = clients[0];
    const caseNumber = String(dto.caseNumber || '').trim();
    const caseTitle = String(dto.caseTitle || '').trim();
    if (!caseTitle || !caseNumber) {
      throw new BadRequestException('Case title and case number are required');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.case.create({
        data: {
          advocateId,
          courtId: dto.courtId || null,
          caseTitle,
          caseNumber,
          caseType: dto.caseType,
          cnrNumber: dto.cnrNumber || null,
          filingNumber: dto.filingNumber || null,
          filingDate: parsePracticeDate(dto.filingDate),
          petitionerName: (dto.petitionerName || primary.name || '').trim(),
          respondentName: (dto.respondentName || (dto as any).oppositeParty || 'Opposite Party').trim(),
          oppositePartyAdvocate: dto.oppositePartyAdvocate || null,
          description: dto.description || null,
          status: CASE_STATUSES.has(dto.status || '') ? dto.status : 'ACTIVE',
          priority: dto.priority || 'MEDIUM',
          feeStatus: FEE_STATUSES.has((dto as any).feeStatus) ? (dto as any).feeStatus : 'PENDING',
          nextHearingDate: parsePracticeDate(dto.nextHearingDate),
          notes: dto.notes || null,
        },
        include: {
          court: { include: { category: true } },
          clientCases: { include: { client: true } },
        },
      });

      await Promise.all(
        clientIds.map((clientId, idx) =>
          tx.clientCase.create({
            data: { clientId, caseId: row.id, isPrimary: idx === 0 },
          }),
        ),
      );
      return row;
    });

    // Re-read so the response always includes the client links written above.
    return this.findOne(advocateId, created.id);
  }

  async findAll(
    advocateId: string,
    filters?: {
      status?: string;
      courtId?: string;
      clientId?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const { status, courtId, clientId, search } = filters || {};
    const page = Math.max(1, Number(filters?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters?.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = {
      advocateId,
      deletedAt: null,
      ...(status && { status }),
      ...(courtId && { courtId }),
      ...(clientId && { clientCases: { some: { clientId } } }),
      ...(search && {
        OR: [
          { caseTitle: { contains: search } },
          { caseNumber: { contains: search } },
          { petitionerName: { contains: search } },
          { respondentName: { contains: search } },
          { cnrNumber: { contains: search } },
          { clientCases: { some: { client: { name: { contains: search } } } } },
          { clientCases: { some: { client: { phone: { contains: search } } } } },
        ],
      }),
    };

    const [cases, total] = await Promise.all([
      this.prisma.case.findMany({
        where,
        include: {
          court: { include: { category: true } },
          clientCases: {
            include: { client: { select: { id: true, name: true, phone: true } } },
          },
          _count: { select: { hearings: true, documents: true, tasks: true } },
        },
        orderBy: [{ nextHearingDate: 'asc' }, { updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.case.count({ where }),
    ]);

    return { data: cases, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findByCourtFolder(advocateId: string, categoryId: string) {
    return this.prisma.case.findMany({
      where: { advocateId, deletedAt: null, court: { categoryId } },
      include: {
        court: { include: { category: true } },
        clientCases: { include: { client: { select: { id: true, name: true } } } },
        _count: { select: { hearings: true, documents: true, tasks: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(advocateId: string, id: string) {
    const case_ = await this.prisma.case.findFirst({
      where: { id, advocateId, deletedAt: null },
      include: {
        court: { include: { category: true } },
        clientCases: { include: { client: true } },
        hearings: {
          orderBy: { hearingDate: 'desc' },
          include: { documents: { include: { document: true } } },
        },
        documents: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
        tasks: {
          where: { deletedAt: null },
          orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }],
        },
        connectedCasesAsParent: {
          include: { childCase: { include: { court: true } } },
        },
        connectedCasesAsChild: {
          include: { parentCase: { include: { court: true } } },
        },
      },
    });

    if (!case_) throw new NotFoundException('Case not found');
    return case_;
  }

  async update(advocateId: string, id: string, dto: UpdateCaseDto) {
    await this.verifyOwnership(advocateId, id);
    await this.verifyCourt(advocateId, dto.courtId);

    const clientIds =
      dto.clientIds !== undefined ? Array.from(new Set(dto.clientIds || [])) : undefined;
    if (clientIds !== undefined) {
      if (clientIds.length === 0) {
        throw new BadRequestException('A case must keep at least one linked client');
      }
      await this.verifyClients(advocateId, clientIds);
    }

    if (dto.feeStatus !== undefined && !FEE_STATUSES.has(dto.feeStatus)) {
      throw new BadRequestException('Fee status must be PENDING or RECEIVED');
    }
    if (dto.status !== undefined && !CASE_STATUSES.has(dto.status)) {
      throw new BadRequestException('Unsupported case status');
    }

    const data: any = {};
    for (const key of [
      'caseTitle',
      'caseNumber',
      'caseType',
      'cnrNumber',
      'filingNumber',
      'petitionerName',
      'respondentName',
      'oppositePartyAdvocate',
      'description',
      'notes',
      'priority',
      'feeStatus',
    ] as const) {
      if ((dto as any)[key] !== undefined) data[key] = (dto as any)[key];
    }
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.courtId !== undefined) data.courtId = dto.courtId === '' ? null : dto.courtId;
    if (dto.filingDate !== undefined) data.filingDate = parsePracticeDate(dto.filingDate);
    if (dto.nextHearingDate !== undefined) {
      data.nextHearingDate = parsePracticeDate(dto.nextHearingDate);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.case.update({ where: { id }, data });
      if (clientIds !== undefined) {
        await tx.clientCase.deleteMany({ where: { caseId: id } });
        await Promise.all(
          clientIds.map((clientId, idx) =>
            tx.clientCase.create({ data: { clientId, caseId: id, isPrimary: idx === 0 } }),
          ),
        );
      }
    });

    return this.findOne(advocateId, id);
  }

  async remove(advocateId: string, id: string) {
    await this.verifyOwnership(advocateId, id);
    return this.prisma.case.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async getStats(advocateId: string) {
    const today = startOfPracticeDay();
    const tomorrow = addPracticeDays(today, 1);
    const nextWeek = addPracticeDays(today, 7);
    const endToday = endOfPracticeDay();

    const [
      totalCases,
      activeCases,
      pendingCases,
      disposedCases,
      totalClients,
      todayHearings,
      tomorrowHearings,
      upcomingHearings,
      pendingTasks,
      overdueTasks,
    ] = await Promise.all([
      this.prisma.case.count({ where: { advocateId, deletedAt: null } }),
      this.prisma.case.count({ where: { advocateId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.case.count({ where: { advocateId, deletedAt: null, status: 'PENDING' } }),
      this.prisma.case.count({ where: { advocateId, deletedAt: null, status: 'DISPOSED' } }),
      this.prisma.client.count({ where: { advocateId, deletedAt: null } }),
      this.prisma.hearing.count({
        where: { case: { advocateId }, hearingDate: { gte: today, lt: tomorrow } },
      }),
      this.prisma.hearing.count({
        where: { case: { advocateId }, hearingDate: { gte: tomorrow, lt: addPracticeDays(tomorrow, 1) } },
      }),
      this.prisma.hearing.count({
        where: { case: { advocateId }, hearingDate: { gte: today, lt: nextWeek } },
      }),
      this.prisma.task.count({
        where: {
          advocateId,
          deletedAt: null,
          status: { in: ['PENDING', 'IN_PROGRESS', 'NOT_STARTED'] },
        },
      }),
      this.prisma.task.count({
        where: {
          advocateId,
          deletedAt: null,
          dueDate: { lt: endToday },
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
        },
      }),
    ]);

    return {
      totalCases,
      activeCases,
      pendingCases,
      disposedCases,
      totalClients,
      todayHearings,
      tomorrowHearings,
      upcomingHearings,
      pendingTasks,
      overdueTasks,
    };
  }

  private async verifyOwnership(advocateId: string, caseId: string) {
    const case_ = await this.prisma.case.findFirst({
      where: { id: caseId, advocateId, deletedAt: null },
    });
    if (!case_) throw new NotFoundException('Case not found');
    return case_;
  }

  private async verifyCourt(advocateId: string, courtId?: string | null) {
    if (!courtId) return null;
    const court = await this.prisma.court.findFirst({
      where: { id: courtId, advocateId, isActive: true },
    });
    if (!court) throw new ForbiddenException('Selected court does not belong to your practice');
    return court;
  }

  private async verifyClients(advocateId: string, clientIds: string[]) {
    const clients = await this.prisma.client.findMany({
      where: { id: { in: clientIds }, advocateId, deletedAt: null },
    });
    if (clients.length !== clientIds.length) {
      throw new ForbiddenException('One or more selected clients do not belong to your practice');
    }
    // Preserve the order submitted by the advocate so the first is primary.
    return clientIds.map((id) => clients.find((c) => c.id === id)!);
  }
}
