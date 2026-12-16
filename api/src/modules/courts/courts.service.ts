import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCourtCategoryDto, UpdateCourtCategoryDto } from './dto/create-court-category.dto';
import { CreateCourtDto, UpdateCourtDto } from './dto/create-court.dto';

export const DEFAULT_COURT_CATEGORIES = [
  { name: 'High Court', nameTA: 'உயர் நீதிமன்றம்', sortOrder: 1 },
  { name: 'District Court', nameTA: 'மாவட்ட நீதிமன்றம்', sortOrder: 2 },
  { name: 'Sub Court', nameTA: 'சார்பு நீதிமன்றம்', sortOrder: 3 },
  { name: 'District Munsif Court', nameTA: 'மாவட்ட உரிமையியல் நீதிமன்றம்', sortOrder: 4 },
  { name: 'Judicial Magistrate Court', nameTA: 'குற்றவியல் நடுவர் நீதிமன்றம்', sortOrder: 5 },
  { name: 'Chief Judicial Magistrate Court', nameTA: 'தலைமை குற்றவியல் நடுவர் நீதிமன்றம்', sortOrder: 6 },
  { name: 'Sessions Court', nameTA: 'அமர்வு நீதிமன்றம்', sortOrder: 7 },
  { name: 'Family Court', nameTA: 'குடும்ப நல நீதிமன்றம்', sortOrder: 8 },
  { name: 'Special Court', nameTA: 'சிறப்பு நீதிமன்றம்', sortOrder: 9 },
  { name: 'Consumer Court', nameTA: 'நுகர்வோர் நீதிமன்றம்', sortOrder: 10 },
  { name: 'Other Courts', nameTA: 'பிற நீதிமன்றங்கள்', sortOrder: 11 },
];

@Injectable()
export class CourtsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Seed default court categories for a newly registered advocate
   */
  async seedDefaultCategories(advocateId: string) {
    for (const cat of DEFAULT_COURT_CATEGORIES) {
      const existing = await this.prisma.courtCategory.findUnique({
        where: {
          advocateId_name: {
            advocateId,
            name: cat.name,
          },
        },
      });

      if (!existing) {
        await this.prisma.courtCategory.create({
          data: {
            advocateId,
            name: cat.name,
            nameTA: cat.nameTA,
            sortOrder: cat.sortOrder,
            isDefault: true,
            isActive: true,
          },
        });
      }
    }
  }

  // ─── CATEGORIES ──────────────────────────────────────────────────────────

  async findAllCategories(advocateId: string) {
    return this.prisma.courtCategory.findMany({
      where: { advocateId, isActive: true },
      include: {
        courts: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
        _count: {
          select: { courts: true },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async findCategoryById(advocateId: string, id: string) {
    const category = await this.prisma.courtCategory.findFirst({
      where: { id, advocateId },
      include: {
        courts: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
      },
    });

    if (!category) {
      throw new NotFoundException('Court category not found');
    }

    return category;
  }

  async createCategory(advocateId: string, dto: CreateCourtCategoryDto) {
    const existing = await this.prisma.courtCategory.findUnique({
      where: {
        advocateId_name: {
          advocateId,
          name: dto.name,
        },
      },
    });

    if (existing) {
      throw new ConflictException(`Category "${dto.name}" already exists`);
    }

    return this.prisma.courtCategory.create({
      data: {
        advocateId,
        name: dto.name,
        nameTA: dto.nameTA,
        sortOrder: dto.sortOrder ?? 0,
        isDefault: false,
      },
    });
  }

  async updateCategory(advocateId: string, id: string, dto: UpdateCourtCategoryDto) {
    await this.findCategoryById(advocateId, id);

    return this.prisma.courtCategory.update({
      where: { id },
      data: {
        name: dto.name,
        nameTA: dto.nameTA,
        sortOrder: dto.sortOrder,
        isActive: dto.isActive,
      },
    });
  }

  async deleteCategory(advocateId: string, id: string) {
    await this.findCategoryById(advocateId, id);

    return this.prisma.courtCategory.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // ─── COURTS ──────────────────────────────────────────────────────────────

  async findAllCourts(advocateId: string, categoryId?: string, search?: string) {
    return this.prisma.court.findMany({
      where: {
        advocateId,
        isActive: true,
        ...(categoryId && { categoryId }),
        ...(search && {
          OR: [
            { name: { contains: search } },
            { location: { contains: search } },
            { district: { contains: search } },
            { state: { contains: search } },
          ],
        }),
      },
      include: {
        category: true,
        _count: {
          select: { cases: { where: { deletedAt: null } } },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findCourtById(advocateId: string, id: string) {
    const court = await this.prisma.court.findFirst({
      where: { id, advocateId },
      include: {
        category: true,
        _count: {
          select: { cases: { where: { deletedAt: null } } },
        },
      },
    });

    if (!court) {
      throw new NotFoundException('Court not found');
    }

    return court;
  }

  async createCourt(advocateId: string, dto: CreateCourtDto) {
    // Verify category exists and belongs to advocate
    await this.findCategoryById(advocateId, dto.categoryId);

    const name = String(dto.name || '').trim();
    if (!name) {
      throw new ConflictException('Court name is required');
    }

    // Reuse an existing court rather than creating a duplicate record when the
    // advocate picks/enters the same court again. SQLite is case-sensitive for
    // `contains`, so compare normalised strings in memory within the advocate's
    // own court set (courts are private to an advocate in this data model).
    const existing = await this.prisma.court.findMany({
      where: { advocateId, categoryId: dto.categoryId, isActive: true },
    });
    const norm = (v?: string | null) => String(v || '').trim().toLowerCase();
    const match = existing.find(
      (court) =>
        norm(court.name) === norm(name) &&
        norm(court.location) === norm(dto.location) &&
        norm(court.district) === norm(dto.district),
    );
    if (match) {
      return this.prisma.court.findFirst({
        where: { id: match.id },
        include: { category: true },
      });
    }

    return this.prisma.court.create({
      data: {
        advocateId,
        categoryId: dto.categoryId,
        name,
        location: dto.location ? String(dto.location).trim() : null,
        district: dto.district ? String(dto.district).trim() : null,
        state: dto.state || 'Tamil Nadu',
      },
      include: { category: true },
    });
  }

  async updateCourt(advocateId: string, id: string, dto: UpdateCourtDto) {
    await this.findCourtById(advocateId, id);

    if (dto.categoryId) {
      await this.findCategoryById(advocateId, dto.categoryId);
    }

    return this.prisma.court.update({
      where: { id },
      data: {
        categoryId: dto.categoryId,
        name: dto.name,
        location: dto.location,
        district: dto.district,
        state: dto.state,
        isActive: dto.isActive,
      },
      include: { category: true },
    });
  }

  async deleteCourt(advocateId: string, id: string) {
    const court = await this.findCourtById(advocateId, id);
    const linked = await this.prisma.case.count({
      where: { courtId: id, deletedAt: null },
    });
    if (linked > 0 || (court as any)._count?.cases > 0) {
      throw new ConflictException(
        `This court is linked to ${linked || (court as any)._count.cases} case(s). Reassign those cases before removing it.`,
      );
    }
    // Soft-deactivate; never delete a court row that cases may reference.
    return this.prisma.court.update({ where: { id }, data: { isActive: false } });
  }
}

