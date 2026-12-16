import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class LegalLibraryService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: any) {
    return this.prisma.legalReference.create({
      data: {
        advocateId,
        ...this.mapData(dto),
        type: dto.type || 'OTHER',
      },
    });
  }

  private mapData(dto: any) {
    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.content !== undefined) data.content = dto.content;
    if (dto.citation !== undefined) data.citation = dto.citation;
    if (dto.url !== undefined) data.externalUrl = dto.url;
    if (dto.externalUrl !== undefined) data.externalUrl = dto.externalUrl;
    if (dto.isBookmarked !== undefined) data.isBookmarked = dto.isBookmarked;
    if (dto.tags !== undefined) {
      data.tags = Array.isArray(dto.tags) ? JSON.stringify(dto.tags) : dto.tags;
    }
    return data;
  }

  async findAll(advocateId: string, params: any = {}) {
    const { search, type, bookmarked, page = 1, limit = 30 } = params;
    const where: any = { advocateId };
    if (type) where.type = type;
    if (bookmarked === 'true') where.isBookmarked = true;
    if (search) where.OR = [
      { title: { contains: search } },
      { content: { contains: search } },
      { citation: { contains: search } },
    ];
    const [data, total] = await Promise.all([
      this.prisma.legalReference.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (Number(page) - 1) * Number(limit), take: Number(limit) }),
      this.prisma.legalReference.count({ where }),
    ]);
    return { data, meta: { total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) } };
  }

  async findOne(advocateId: string, id: string) {
    return this.prisma.legalReference.findFirst({ where: { id, advocateId } });
  }

  async update(advocateId: string, id: string, dto: any) {
    return this.prisma.legalReference.updateMany({ where: { id, advocateId }, data: this.mapData(dto) });
  }

  async remove(advocateId: string, id: string) {
    return this.prisma.legalReference.deleteMany({ where: { id, advocateId } });
  }

  async toggleBookmark(advocateId: string, id: string) {
    const ref = await this.prisma.legalReference.findFirst({ where: { id, advocateId } });
    if (!ref) return;
    return this.prisma.legalReference.update({ where: { id }, data: { isBookmarked: !ref.isBookmarked } });
  }
}

