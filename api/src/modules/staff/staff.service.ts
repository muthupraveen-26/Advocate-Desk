import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class StaffService {
  constructor(private prisma: PrismaService) {}

  async create(advocateId: string, dto: any) {
    const hashedPw = await bcrypt.hash(dto.password || Math.random().toString(36).slice(-8), 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash: hashedPw,
        role: 'STAFF',
        staffAccount: {
          create: {
            advocateId,
            name: dto.name,
            phone: dto.phone,
          },
        },
      },
      include: { staffAccount: true },
    });
    const { passwordHash, refreshToken, mfaSecret, ...safe } = user;
    return safe;
  }

  async findAll(advocateId: string) {
    return this.prisma.staffAccount.findMany({
      where: { advocateId, isActive: true },
      include: { user: { select: { id: true, email: true, lastLoginAt: true } } },
    });
  }

  async updatePermissions(advocateId: string, staffId: string, permissions: any) {
    const staff = await this.prisma.staffAccount.findFirst({ where: { id: staffId, advocateId } });
    if (!staff) return;

    const existingPerm = await this.prisma.staffPermission.findFirst({ where: { staffId } });
    if (existingPerm) {
      return this.prisma.staffPermission.update({ where: { staffId }, data: permissions });
    }
    return this.prisma.staffPermission.create({ data: { staffId, ...permissions } });
  }

  async deactivate(advocateId: string, staffId: string) {
    return this.prisma.staffAccount.updateMany({
      where: { id: staffId, advocateId },
      data: { isActive: false },
    });
  }
}

