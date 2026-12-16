import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import * as bcrypt from 'bcrypt';
import { ensureAdvocateCode } from '../../common/advocate-id';
import { assertStrongPassword } from '../../common/password-policy';

const CHANGE_PASSWORD_WINDOW_SECONDS = 15 * 60;

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private rateLimit: RateLimitService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { advocateProfile: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.advocateProfile && !user.advocateProfile.advocateCode) {
      await ensureAdvocateCode(this.prisma, user.advocateProfile.id);
      return this.getProfile(userId);
    }
    const { passwordHash, refreshToken, mfaSecret, ...safe } = user;
    return safe;
  }

  async updateProfile(userId: string, dto: any) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { advocateProfile: true } });
    if (!user) throw new NotFoundException('User not found');

    if (user.advocateProfile) {
      await ensureAdvocateCode(this.prisma, user.advocateProfile.id);
      const enrollmentNumber =
        dto.enrollmentNumber !== undefined ? dto.enrollmentNumber : dto.barCouncilNumber;
      await this.prisma.advocateProfile.update({
        where: { id: user.advocateProfile.id },
        data: {
          name: dto.name,
          officeMobile: dto.phone || dto.officeMobile,
          barCouncilNumber: dto.barCouncilNumber,
          enrollmentNumber,
          officeAddress: dto.officeAddress,
          officeWebsite: dto.website,
        },
      });
    }
    return this.getProfile(userId);
  }

  async updateSettings(userId: string, dto: any) {
    const allowed = [
      'language',
      'theme',
      'timezone',
      'emailNotifications',
      'pushNotifications',
      'inAppNotifications',
      'browserNotifications',
      'defaultReminderDays',
    ];
    const data: any = {};
    for (const key of allowed) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    if (data.timezone !== undefined && data.timezone !== 'Asia/Kolkata') {
      // The practice timezone is deliberately fixed for Phase 5 so calendar
      // dates and reminder boundaries are unambiguous.
      data.timezone = 'Asia/Kolkata';
    }
    const settings = await this.prisma.userSettings.findFirst({ where: { userId } });
    if (settings) {
      return this.prisma.userSettings.update({ where: { id: settings.id }, data });
    }
    return this.prisma.userSettings.create({ data: { userId, ...data } });
  }

  async changePassword(
    userId: string,
    dto: { currentPassword: string; newPassword: string; confirmPassword?: string },
    ip = 'unknown',
  ) {
    const [byUser, byIp] = await Promise.all([
      this.rateLimit.consume(`change-password-user:${userId}`, 5, CHANGE_PASSWORD_WINDOW_SECONDS),
      this.rateLimit.consume(
        `change-password-ip:${ip || 'unknown'}`,
        15,
        CHANGE_PASSWORD_WINDOW_SECONDS,
      ),
    ]);
    if (!byUser.allowed || !byIp.allowed) {
      throw new HttpException(
        'Too many password change attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive || user.deletedAt) throw new NotFoundException('User not found');

    const valid = await bcrypt.compare(String(dto.currentPassword || ''), user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const password = assertStrongPassword(dto.newPassword, dto.confirmPassword);
    if (await bcrypt.compare(password, user.passwordHash)) {
      throw new BadRequestException('The new password must be different from your current password.');
    }

    const hashed = await bcrypt.hash(password, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: hashed,
        passwordChangedAt: new Date(),
        // Revoke every other session. The current client must sign in again.
        refreshToken: null,
        sessionVersion: { increment: 1 },
        resetPasswordToken: null,
        resetPasswordExpiry: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'ADVOCATE_PASSWORD_CHANGED',
          entity: 'User',
          entityId: userId,
          newValues: JSON.stringify({ ip, sessionsRevoked: true }).slice(0, 4000),
        },
      });
    } catch {
      // Password change already succeeded; audit failure is non-fatal.
    }

    return {
      success: true,
      sessionsRevoked: true,
      message: 'Password changed successfully. Please sign in again with your new password.',
    };
  }

  async uploadPhoto(userId: string, file: Express.Multer.File) {
    const { key } = await this.storage.saveFile(file.buffer, file.originalname, userId, file.mimetype);
    const url = this.storage.getPublicUrl(key);
    await this.prisma.advocateProfile.updateMany({ where: { userId }, data: { profilePhoto: url } });
    return { photoUrl: url };
  }
}

