import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp';
import {
  effectivePermissions,
  isAdminRole,
  isSuperAdmin,
  normalizePermissions,
} from '../auth/admin-permissions';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const LOGIN_WINDOW_SECONDS = 10 * 60;
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_MAX_PER_IP = 40;
const RESET_WINDOW_SECONDS = 15 * 60;
const RESET_MAX_PER_EMAIL = 3;
const RESET_MAX_PER_IP = 15;
const RESET_TOKEN_MINUTES = 30;

@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private email: EmailService,
    private rateLimit: RateLimitService,
  ) {}

  isAdminUser(user: any) {
    // Only the database role grants administrator access. ADMIN_EMAILS is not
    // an authorization source and can never auto-promote an account.
    return isAdminRole(user);
  }

  private sanitize(user: any) {
    const {
      passwordHash,
      refreshToken,
      mfaSecret,
      mfaPendingSecret,
      resetPasswordToken,
      resetPasswordExpiry,
      emailVerifyToken,
      ...safe
    } = user;
    return {
      ...safe,
      permissions: effectivePermissions(user),
      declaredPermissions: normalizePermissions(user?.permissions),
      isSuperAdmin: isSuperAdmin(user),
      isAdmin: this.isAdminUser(user),
    };
  }

  private rateKey(email: string, ip: string) {
    return `${String(email || '').toLowerCase()}|${ip || 'unknown'}`;
  }

  private async checkRateLimit(email: string, ip: string) {
    const [perIdentity, perIp] = await Promise.all([
      this.rateLimit.consume(
        `admin-login:${this.rateKey(email, ip)}`,
        LOGIN_MAX_ATTEMPTS,
        LOGIN_WINDOW_SECONDS,
      ),
      this.rateLimit.consume(
        `admin-login-ip:${ip || 'unknown'}`,
        LOGIN_MAX_PER_IP,
        LOGIN_WINDOW_SECONDS,
      ),
    ]);
    if (!perIdentity.allowed || !perIp.allowed) {
      throw new HttpException(
        'Too many sign-in attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async clearAttempts(email: string, ip: string) {
    await this.rateLimit.reset(`admin-login:${this.rateKey(email, ip)}`);
  }

  /**
   * Small increasing delay after each failed password. Combined with the
   * database lockout this makes scripted guessing expensive without ever
   * locking a legitimate user out permanently.
   */
  private async progressiveDelay(attempts: number) {
    const delayMs = Math.min(250 * Math.max(1, attempts), 2000);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  async login(
    body: { email?: string; password?: string; totp?: string },
    ctx: { ip?: string; userAgent?: string } = {},
  ) {
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const ip = ctx.ip || 'unknown';
    if (!email || !password) {
      throw new BadRequestException('Email and password are required');
    }

    await this.checkRateLimit(email, ip);

    const user = await this.prisma.user.findUnique({ where: { email } });
    const now = new Date();

    // Generic response prevents account enumeration.
    const invalid = () => new UnauthorizedException('Invalid administrator credentials');

    if (!user || !user.isActive || user.deletedAt) {
      await this.progressiveDelay(1);
      await this.securityEvent('ADMIN_LOGIN_FAILED', {
        email,
        ip,
        userAgent: ctx.userAgent,
        result: 'FAILED',
        reason: 'unknown-or-inactive',
      });
      await this.audit(null, 'ADMIN_LOGIN_FAILED', 'User', null, { email, ip, reason: 'unknown-or-inactive' }, 'FAILED');
      throw invalid();
    }
    if (user.lockedUntil && user.lockedUntil > now) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60000);
      await this.securityEvent('ADMIN_LOGIN_LOCKED', {
        email,
        userId: user.id,
        actorRole: user.role,
        ip,
        userAgent: ctx.userAgent,
        result: 'DENIED',
        reason: 'account-locked',
        metadata: { minutes },
      });
      throw new HttpException(
        `Account temporarily locked after repeated failed attempts. Try again in ${minutes} minute(s).`,
        423,
      );
    }

    const passwordOk = await bcrypt.compare(password, user.passwordHash);
    if (!passwordOk) {
      const attempts = Number(user.failedLoginAttempts || 0) + 1;
      const lockedUntil =
        attempts >= MAX_FAILED_ATTEMPTS
          ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
          : null;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil,
        },
      });
      await this.audit(user.id, 'ADMIN_LOGIN_FAILED', 'User', user.id, {
        email,
        ip,
        attempts,
        locked: Boolean(lockedUntil),
      }, 'FAILED');
      await this.securityEvent('ADMIN_LOGIN_FAILED', {
        email,
        userId: user.id,
        actorRole: user.role,
        ip,
        userAgent: ctx.userAgent,
        result: 'FAILED',
        reason: 'wrong-password',
        metadata: { attempts, locked: Boolean(lockedUntil) },
      });
      await this.progressiveDelay(attempts);
      if (lockedUntil) {
        throw new HttpException(
          `Account locked for ${LOCK_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} failed attempts.`,
          423,
        );
      }
      throw invalid();
    }

    // Password is correct — now enforce the administrator role server-side.
    if (!this.isAdminUser(user)) {
      await this.audit(user.id, 'ADMIN_LOGIN_DENIED', 'User', user.id, { email, ip, reason: 'not-admin' }, 'DENIED');
      await this.securityEvent('ADMIN_LOGIN_DENIED', {
        email,
        userId: user.id,
        actorRole: user.role,
        ip,
        userAgent: ctx.userAgent,
        result: 'DENIED',
        reason: 'not-admin',
      });
      throw new UnauthorizedException('This account does not have administrator access');
    }

    if (user.mfaEnabled) {
      const code = String(body?.totp || '').trim();
      if (!code) {
        throw new HttpException(
          { statusCode: HttpStatus.UNAUTHORIZED, message: 'Multi-factor authentication code required', mfaRequired: true },
          HttpStatus.UNAUTHORIZED,
        );
      }
      if (!verifyTotp(user.mfaSecret || '', code)) {
        await this.audit(user.id, 'ADMIN_MFA_FAILED', 'User', user.id, { email, ip }, 'FAILED');
        await this.securityEvent('ADMIN_MFA_FAILED', {
          email,
          userId: user.id,
          actorRole: user.role,
          ip,
          userAgent: ctx.userAgent,
          result: 'FAILED',
          reason: 'invalid-totp',
        });
        throw new UnauthorizedException('Invalid multi-factor authentication code');
      }
    }

    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      Number(user.sessionVersion || 0),
    );
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
        refreshToken: await bcrypt.hash(tokens.refreshToken, 10),
      },
    });
    await this.clearAttempts(email, ip);
    await this.audit(user.id, 'ADMIN_LOGIN_SUCCESS', 'User', user.id, { email, ip });
    await this.securityEvent('ADMIN_LOGIN_SUCCESS', {
      email,
      userId: user.id,
      actorRole: user.role,
      ip,
      userAgent: ctx.userAgent,
      result: 'SUCCESS',
    });

    return {
      user: this.sanitize(updated),
      ...tokens,
    };
  }

  async refresh(userId: string, refreshToken: string, tokenVersion?: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive || user.deletedAt || !this.isAdminUser(user) || !user.refreshToken) {
      throw new UnauthorizedException('Administrator session expired');
    }
    if (
      tokenVersion !== undefined &&
      Number(tokenVersion) !== Number(user.sessionVersion ?? 0)
    ) {
      throw new UnauthorizedException('Administrator session expired');
    }
    const valid = await bcrypt.compare(String(refreshToken || ''), user.refreshToken);
    if (!valid) throw new UnauthorizedException('Administrator session expired');
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      Number(user.sessionVersion || 0),
    );
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: await bcrypt.hash(tokens.refreshToken, 10) },
    });
    return { ...tokens, user: this.sanitize(user) };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive || user.deletedAt || !this.isAdminUser(user)) {
      throw new UnauthorizedException('Administrator access required');
    }
    return this.sanitize(user);
  }

  async logout(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        refreshToken: null,
        sessionVersion: { increment: 1 },
      },
    });
    await this.audit(userId, 'ADMIN_LOGOUT', 'User', userId, {}, 'SUCCESS');
    await this.securityEvent('ADMIN_LOGOUT', {
      userId,
      actorRole: user?.role,
      result: 'SUCCESS',
    });
    return { message: 'Signed out' };
  }

  // ─── MFA ──────────────────────────────────────────────────────────────────

  async setupMfa(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !this.isAdminUser(user)) throw new UnauthorizedException();
    if (user.mfaEnabled) throw new BadRequestException('Multi-factor authentication is already enabled');
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaPendingSecret: secret },
    });
    return {
      secret,
      otpauthUrl: otpauthUrl(secret, user.email),
      instructions:
        'Add this secret to any TOTP authenticator app (Google Authenticator, Microsoft Authenticator, 1Password), then confirm with the 6-digit code.',
    };
  }

  async enableMfa(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    if (user.mfaEnabled) throw new BadRequestException('Multi-factor authentication is already enabled');
    if (!user.mfaPendingSecret) throw new BadRequestException('Start MFA setup first');
    if (!verifyTotp(user.mfaPendingSecret, code)) {
      throw new BadRequestException('Invalid authenticator code');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true, mfaSecret: user.mfaPendingSecret, mfaPendingSecret: null },
    });
    await this.audit(userId, 'ADMIN_MFA_ENABLED', 'User', userId, {});
    return { mfaEnabled: true };
  }

  async disableMfa(userId: string, password: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    if (!(await bcrypt.compare(String(password || ''), user.passwordHash))) {
      throw new UnauthorizedException('Password is incorrect');
    }
    if (!user.mfaEnabled) throw new BadRequestException('Multi-factor authentication is not enabled');
    if (!verifyTotp(user.mfaSecret || '', code)) {
      throw new BadRequestException('Invalid authenticator code');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null, mfaPendingSecret: null },
    });
    await this.audit(userId, 'ADMIN_MFA_DISABLED', 'User', userId, {});
    return { mfaEnabled: false };
  }

  // ─── Password management ──────────────────────────────────────────────────

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    if (!(await bcrypt.compare(String(currentPassword || ''), user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    this.assertPasswordStrength(newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await bcrypt.hash(newPassword, 12),
        passwordChangedAt: new Date(),
        refreshToken: null,
        sessionVersion: { increment: 1 },
      },
    });
    await this.audit(userId, 'ADMIN_PASSWORD_CHANGED', 'User', userId, {});
    return { success: true, message: 'Password changed. Please sign in again.' };
  }

  /**
   * Generates a one-time reset token. The raw token is only returned in a
   * non-production environment (and logged for the operator); in production
   * it must be delivered through the configured SMTP provider.
   */
  async requestPasswordReset(emailInput: string, ip = 'unknown') {
    const email = String(emailInput || '').trim().toLowerCase();
    const generic = {
      success: true,
      message:
        'If an administrator account exists for that email, a password reset link has been issued.',
    };

    // Rate limit both per-email and per-IP before touching the database, so
    // this endpoint cannot be used to enumerate accounts or flood a mailbox.
    const [emailLimit, ipLimit] = await Promise.all([
      this.rateLimit.consume(
        `admin-reset-email:${email || 'empty'}`,
        RESET_MAX_PER_EMAIL,
        RESET_WINDOW_SECONDS,
      ),
      this.rateLimit.consume(
        `admin-reset-ip:${ip || 'unknown'}`,
        RESET_MAX_PER_IP,
        RESET_WINDOW_SECONDS,
      ),
    ]);
    if (!emailLimit.allowed || !ipLimit.allowed) {
      throw new HttpException(
        'Too many password reset requests. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = email ? await this.prisma.user.findUnique({ where: { email } }) : null;
    if (!user || !this.isAdminUser(user) || !user.isActive) return generic;

    const token = randomBytes(32).toString('hex');
    const hashed = createHash('sha256').update(token).digest('hex');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordToken: hashed,
        resetPasswordExpiry: new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000),
      },
    });

    const baseUrl = String(
      process.env.FRONTEND_URL || this.config.get('FRONTEND_URL') || 'https://localhost',
    ).replace(/\/+$/, '');
    const resetUrl = `${baseUrl}/admin/login?token=${encodeURIComponent(token)}`;
    const delivery = await this.email.sendPasswordReset({
      to: user.email,
      resetUrl,
      expiresInMinutes: RESET_TOKEN_MINUTES,
      audience: 'admin',
    });
    await this.audit(user.id, 'ADMIN_PASSWORD_RESET_REQUESTED', 'User', user.id, {
      email,
      ip,
      emailDelivered: delivery.sent,
    });
    if (!delivery.sent) {
      this.logger.error(
        `Administrator reset email was not delivered for ${email}: ${delivery.reason || 'unknown error'}`,
      );
    }

    if (process.env.NODE_ENV === 'production') {
      // The token is NEVER returned over the API or written to logs in
      // production. It only travels through the configured SMTP provider.
      return generic;
    }
    this.logger.warn(`[development only] Administrator password reset token for ${email}: ${token}`);
    return { ...generic, devToken: token, expiresInMinutes: RESET_TOKEN_MINUTES };
  }

  async resetPassword(token: string, newPassword: string, ip = 'unknown') {
    if (!token) throw new BadRequestException('Reset token is required');
    const attempt = await this.rateLimit.consume(
      `admin-reset-submit:${ip || 'unknown'}`,
      10,
      RESET_WINDOW_SECONDS,
    );
    if (!attempt.allowed) {
      throw new HttpException(
        'Too many password reset attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.assertPasswordStrength(newPassword);
    const hashed = createHash('sha256').update(String(token)).digest('hex');
    const user = await this.prisma.user.findFirst({
      where: {
        resetPasswordToken: hashed,
        resetPasswordExpiry: { gt: new Date() },
      },
    });
    if (!user || !this.isAdminUser(user)) {
      throw new BadRequestException('This reset token is invalid or has expired');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(newPassword, 12),
        resetPasswordToken: null,
        resetPasswordExpiry: null,
        refreshToken: null,
        passwordChangedAt: new Date(),
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });
    await this.audit(user.id, 'ADMIN_PASSWORD_RESET_COMPLETED', 'User', user.id, {});
    return { success: true, message: 'Password reset. You can now sign in.' };
  }

  private assertPasswordStrength(password: string) {
    const value = String(password || '');
    if (value.length < 12) {
      throw new BadRequestException('Password must be at least 12 characters long');
    }
    if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
      throw new BadRequestException(
        'Password must include upper case, lower case, a number and a symbol',
      );
    }
  }

  private async generateTokens(
    userId: string,
    email: string,
    role: string,
    sessionVersion = 0,
  ) {
    const payload = { sub: userId, email, role, scope: 'admin', sessionVersion };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_SECRET'),
        expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);
    return { accessToken, refreshToken };
  }

  private async audit(
    userId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    values: any,
    result = 'SUCCESS',
  ) {
    if (!userId) return;
    try {
      const actor = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          actorRole: actor?.role || 'UNKNOWN',
          action,
          result,
          entity,
          entityId: entityId || undefined,
          newValues: JSON.stringify(values || {}).slice(0, 4000),
        },
      });
    } catch (error: any) {
      this.logger.warn(`Admin audit log failed: ${error?.message || error}`);
    }
  }

  private async securityEvent(
    action: string,
    data: {
      email?: string;
      userId?: string | null;
      actorRole?: string;
      result?: string;
      reason?: string;
      ip?: string;
      userAgent?: string;
      metadata?: any;
    } = {},
  ) {
    try {
      await this.prisma.securityEvent.create({
        data: {
          action,
          email: data.email ? String(data.email).slice(0, 320) : undefined,
          userId: data.userId || undefined,
          actorRole: data.actorRole,
          result: data.result || 'SUCCESS',
          reason: data.reason,
          ipAddress: data.ip,
          userAgent: data.userAgent ? String(data.userAgent).slice(0, 500) : undefined,
          metadata: JSON.stringify(data.metadata || {}).slice(0, 4000),
        },
      });
    } catch (error: any) {
      this.logger.warn(`Security event log failed: ${error?.message || error}`);
    }
  }
}
