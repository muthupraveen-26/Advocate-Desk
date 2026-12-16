import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const FEE_STATUSES = new Set(['PENDING', 'RECEIVED']);

/**
 * Phase 5 — simplified client management.
 *
 * A client is created with a name and mobile number only. Email, address and
 * notes are optional. No fee amount is required or stored here; the only
 * financial signal is the deliberate PENDING/RECEIVED tracker. Historical
 * Payment rows are never deleted or recalculated by this service.
 */
@Injectable()
export class ClientsService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: any) {
    const name = String(dto.name || '').trim();
    const phone = String(dto.phone || '').trim();
    if (!name) throw new BadRequestException('Client name is required');
    if (!phone) throw new BadRequestException('Client mobile number is required');

    const data = {
      name,
      phone,
      email: dto.email ? String(dto.email).trim() : null,
      address: dto.address ? String(dto.address).trim() : null,
      notes: dto.notes ? String(dto.notes).trim() : null,
      whatsapp: dto.whatsapp ? String(dto.whatsapp).trim() : null,
      feeStatus: FEE_STATUSES.has(dto.feeStatus) ? dto.feeStatus : 'PENDING',
    };

    return this.prisma.client.create({ data: { advocateId, ...data } });
  }

  async findAll(advocateId: string, params: any = {}) {
    const { search, page = 1, limit = 20 } = params;
    const take = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (Math.max(1, Number(page) || 1) - 1) * take;
    const where: any = { advocateId, deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.client.findMany({
        where,
        include: {
          clientCases: {
            include: {
              case: {
                select: {
                  id: true,
                  caseNumber: true,
                  caseTitle: true,
                  status: true,
                  feeStatus: true,
                  nextHearingDate: true,
                },
              },
            },
          },
          _count: { select: { clientCases: true, tasks: true } },
        },
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      this.prisma.client.count({ where }),
    ]);
    return { data, meta: { total, page: Number(page) || 1, limit: take, totalPages: Math.ceil(total / take) } };
  }

  async findOne(advocateId: string, id: string) {
    const client = await this.prisma.client.findFirst({
      where: { id, advocateId, deletedAt: null },
      include: {
        clientCases: {
          include: { case: { include: { court: { include: { category: true } } } } },
        },
        tasks: {
          where: { deletedAt: null },
          orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
          take: 50,
        },
      },
    });
    if (!client) throw new NotFoundException('Client not found');
    return client;
  }

  async update(advocateId: string, id: string, dto: any) {
    await this.verify(advocateId, id);
    if (dto.name !== undefined && !String(dto.name || '').trim()) {
      throw new BadRequestException('Client name cannot be empty');
    }
    if (dto.phone !== undefined && !String(dto.phone || '').trim()) {
      throw new BadRequestException('Client mobile number cannot be empty');
    }
    const data: any = {};
    for (const key of ['name', 'phone', 'email', 'address', 'notes', 'whatsapp']) {
      if (dto[key] !== undefined) data[key] = dto[key] === null ? null : String(dto[key]).trim();
    }
    if (dto.feeStatus !== undefined) {
      if (!FEE_STATUSES.has(dto.feeStatus)) {
        throw new NotFoundException('Fee status must be PENDING or RECEIVED');
      }
      data.feeStatus = dto.feeStatus;
    }
    return this.prisma.client.update({ where: { id }, data });
  }

  /**
   * Archive only. Linked cases, tasks and historical payments stay intact and
   * keep their foreign keys. This is the safe deletion rule required by the
   * client-case relationship contract.
   */
  async remove(advocateId: string, id: string) {
    await this.verify(advocateId, id);
    return this.prisma.client.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async verify(advocateId: string, id: string) {
    const c = await this.prisma.client.findFirst({ where: { id, advocateId, deletedAt: null } });
    if (!c) throw new NotFoundException('Client not found');
    return c;
  }
}
