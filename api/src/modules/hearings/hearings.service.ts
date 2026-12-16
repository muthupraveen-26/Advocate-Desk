import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { parsePracticeDate } from '../../common/timezone';

@Injectable()
export class HearingsService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: any) {
    // Verify case belongs to advocate
    const case_ = await this.prisma.case.findFirst({ where: { id: dto.caseId, advocateId } });
    if (!case_) throw new NotFoundException('Case not found');

    const hearingDate = parsePracticeDate(dto.hearingDate);
    if (!hearingDate) throw new NotFoundException('A valid hearing date is required');
    const nextHearingDate = parsePracticeDate(dto.nextHearingDate ?? null);

    const hearing = await this.prisma.hearing.create({
      data: {
        caseId: dto.caseId,
        hearingDate,
        hearingType: dto.hearingType || 'OTHER',
        purpose: dto.purpose,
        proceedings: dto.proceedings,
        notes: dto.notes,
        privateNotes: dto.privateNotes,
        ordersPassedOn: dto.ordersPassedOn,
        nextHearingDate,
        remarks: dto.remarks,
      },
    });

    // Update case next hearing date
    if (nextHearingDate) {
      await this.prisma.case.update({
        where: { id: dto.caseId },
        data: { nextHearingDate },
      });
    }

    // Create calendar event
    await this.prisma.calendarEvent.create({
      data: {
        advocateId,
        title: `Hearing: ${case_.caseNumber}`,
        description: dto.purpose || dto.proceedings || '',
        startDate: hearingDate,
        eventType: 'HEARING',
        caseId: dto.caseId,
        hearingId: hearing.id,
      },
    });

    return hearing;
  }

  async findByCaseId(advocateId: string, caseId: string) {
    // Verify ownership
    const case_ = await this.prisma.case.findFirst({ where: { id: caseId, advocateId } });
    if (!case_) throw new NotFoundException('Case not found');

    return this.prisma.hearing.findMany({
      where: { caseId },
      include: {
        documents: { include: { document: true } },
      },
      orderBy: { hearingDate: 'desc' },
    });
  }

  async findAll(advocateId: string, params: any = {}) {
    const { upcoming, page = 1, limit = 30 } = params;
    const skip = (page - 1) * limit;
    const today = new Date(); today.setHours(0, 0, 0, 0);

    const where: any = { case: { advocateId } };
    if (upcoming === 'true') where.hearingDate = { gte: today };

    return this.prisma.hearing.findMany({
      where,
      include: {
        case: { select: { id: true, caseNumber: true, caseTitle: true, court: { include: { category: true } } } },
      },
      orderBy: { hearingDate: upcoming === 'true' ? 'asc' : 'desc' },
      skip, take: Number(limit),
    });
  }

  async findOne(advocateId: string, id: string) {
    const hearing = await this.prisma.hearing.findFirst({
      where: { id, case: { advocateId } },
      include: {
        case: true,
        documents: { include: { document: true } },
      },
    });
    if (!hearing) throw new NotFoundException('Hearing not found');
    return hearing;
  }

  async update(advocateId: string, id: string, dto: any) {
    const hearing = await this.prisma.hearing.findFirst({ where: { id, case: { advocateId } } });
    if (!hearing) throw new NotFoundException('Hearing not found');

    return this.prisma.hearing.update({
      where: { id },
      data: {
        ...dto,
        hearingDate: dto.hearingDate ? parsePracticeDate(dto.hearingDate) ?? undefined : undefined,
        nextHearingDate:
          dto.nextHearingDate !== undefined
            ? parsePracticeDate(dto.nextHearingDate)
            : undefined,
      },
    });
  }
}

