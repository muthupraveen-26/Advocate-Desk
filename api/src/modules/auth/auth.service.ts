import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import * as bcrypt from 'bcrypt';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { CourtsService } from '../courts/courts.service';
import { ensureAdvocateCode } from '../../common/advocate-id';
import { assertStrongPassword } from '../../common/password-policy';

const RESET_TOKEN_MINUTES = 30;
const RESET_WINDOW_SECONDS = 15 * 60;
const EMAIL_VERIFY_HOURS = 24;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private config: ConfigService,
    private courtsService: CourtsService,
    private email: EmailService,
    private rateLimit: RateLimitService,
  ) {}

  async register(dto: RegisterDto) {
    // Check if email already exists
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(dto.password, 12);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        role: 'ADVOCATE',
        advocateProfile: {
          create: {
            name: dto.name,
            officeMobile: dto.phone,
            language: dto.language || 'en',
            theme: 'dark',
          },
        },
        settings: {
          create: {
            language: dto.language || 'en',
            theme: 'dark',
          },
        },
      },
      include: {
        advocateProfile: true,
      },
    });

    // Seed default court categories for the new advocate
    if (user.advocateProfile) {
      const advocateCode = await ensureAdvocateCode(this.prisma, user.advocateProfile.id);
      if (advocateCode) user.advocateProfile.advocateCode = advocateCode;
      await this.courtsService.seedDefaultCategories(user.advocateProfile.id);
    }

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email, user.role, user.sessionVersion);

    // Save refresh token
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: await bcrypt.hash(tokens.refreshToken, 10) },
    });

    return {
      user: this.sanitizeUser(user),
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: { advocateProfile: true, staffAccount: true, settings: true },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.generateTokens(user.id, user.email, user.role, user.sessionVersion);

    // Update last login and refresh token
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        refreshToken: await bcrypt.hash(tokens.refreshToken, 10),
      },
    });

    return {
      user: { ...this.sanitizeUser(user), isAdmin: this.isAdminUser(user) },
      profile: user.advocateProfile,
      settings: user.settings,
      ...tokens,
    };
  }

  async refreshTokens(userId: string, refreshToken: string, tokenVersion?: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive || user.deletedAt || !user.refreshToken) {
      throw new UnauthorizedException('Access denied');
    }
    if (
      tokenVersion !== undefined &&
      Number(tokenVersion) !== Number(user.sessionVersion ?? 0)
    ) {
      throw new UnauthorizedException('Access denied');
    }

    const refreshTokenValid = await bcrypt.compare(refreshToken, user.refreshToken);
    if (!refreshTokenValid) {
      throw new UnauthorizedException('Access denied');
    }

    const tokens = await this.generateTokens(user.id, user.email, user.role, user.sessionVersion);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: await bcrypt.hash(tokens.refreshToken, 10) },
    });

    return tokens;
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        refreshToken: null,
        sessionVersion: { increment: 1 },
      },
    });
    return { message: 'Logged out successfully' };
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, isActive: true },
      include: {
        advocateProfile: true,
        staffAccount: { include: { permissions: true } },
        settings: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found or inactive');
    return { ...this.sanitizeUser(user), isAdmin: this.isAdminUser(user) };
  }

  /**
   * Advocate password reset. The response is always generic so the endpoint
   * cannot be used to discover which email addresses have accounts. Tokens are
   * cryptographically random, stored only as a SHA-256 hash, single-use and
   * time-limited.
   */
  async requestPasswordReset(emailInput: string, ip = 'unknown') {
    const email = String(emailInput || '').trim().toLowerCase();
    const generic = {
      success: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    };

    const [byEmail, byIp] = await Promise.all([
      this.rateLimit.consume(`advocate-reset-email:${email || 'empty'}`, 3, RESET_WINDOW_SECONDS),
      this.rateLimit.consume(`advocate-reset-ip:${ip || 'unknown'}`, 15, RESET_WINDOW_SECONDS),
    ]);
    if (!byEmail.allowed || !byIp.allowed) {
      throw new HttpException(
        'Too many password reset requests. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = email
      ? await this.prisma.user.findUnique({ where: { email }, include: { advocateProfile: true } })
      : null;
    if (!user || !user.isActive || user.deletedAt) return generic;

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
    const resetUrl = `${baseUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
    const delivery = await this.email.sendPasswordReset({
      to: user.email,
      name: user.advocateProfile?.name,
      resetUrl,
      expiresInMinutes: RESET_TOKEN_MINUTES,
      audience: 'advocate',
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'ADVOCATE_PASSWORD_RESET_REQUESTED',
          entity: 'User',
          entityId: user.id,
          newValues: JSON.stringify({ email, ip, emailDelivered: delivery.sent }).slice(0, 4000),
        },
      });
    } catch {
      // Never fail the public endpoint because of audit logging.
    }

    if (process.env.NODE_ENV !== 'production') {
      return { ...generic, devToken: token, expiresInMinutes: RESET_TOKEN_MINUTES };
    }
    return generic;
  }

  async resetPassword(token: string, newPassword: string, ip = 'unknown') {
    if (!token) throw new BadRequestException('Reset token is required');
    const attempt = await this.rateLimit.consume(
      `advocate-reset-submit:${ip || 'unknown'}`,
      10,
      RESET_WINDOW_SECONDS,
    );
    if (!attempt.allowed) {
      throw new HttpException(
        'Too many password reset attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    assertStrongPassword(newPassword);

    const hashed = createHash('sha256').update(String(token)).digest('hex');
    const user = await this.prisma.user.findFirst({
      where: {
        resetPasswordToken: hashed,
        resetPasswordExpiry: { gt: new Date() },
        isActive: true,
      },
    });
    if (!user) {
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
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'ADVOCATE_PASSWORD_RESET_COMPLETED',
          entity: 'User',
          entityId: user.id,
          newValues: JSON.stringify({ ip }).slice(0, 4000),
        },
      });
    } catch {
      // ignore
    }
    return { success: true, message: 'Password reset. You can now sign in.' };
  }

  /**
   * Create Password — an invited / reset account sets its first password using
   * the same single-use hashed reset token. There is no public endpoint that
   * accepts an arbitrary user id or email here.
   */
  async createPassword(
    token: string,
    newPassword: string,
    confirmPassword: string,
    ip = 'unknown',
  ) {
    if (!token) throw new BadRequestException('A valid invitation or reset token is required');
    const attempt = await this.rateLimit.consume(
      `advocate-create-password:${ip || 'unknown'}`,
      10,
      RESET_WINDOW_SECONDS,
    );
    if (!attempt.allowed) {
      throw new HttpException(
        'Too many password creation attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    assertStrongPassword(newPassword, confirmPassword);

    const hashed = createHash('sha256').update(String(token)).digest('hex');
    const user = await this.prisma.user.findFirst({
      where: {
        resetPasswordToken: hashed,
        resetPasswordExpiry: { gt: new Date() },
        isActive: true,
        deletedAt: null,
      },
    });
    if (!user) {
      throw new BadRequestException('This invitation or reset link is invalid or has expired');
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
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'ADVOCATE_PASSWORD_CREATED',
          entity: 'User',
          entityId: user.id,
          newValues: JSON.stringify({ ip }).slice(0, 4000),
        },
      });
    } catch {
      // Audit failure must not roll back a successful password change.
    }
    return { success: true, message: 'Password created. You can now sign in.' };
  }

  /**
   * Email verification — request a fresh single-use link.
   *
   * Existing users are not forced to verify. The account is only marked
   * verified when a valid, unexpired token is presented back to the API.
   */
  async requestEmailVerification(userId: string, ip = 'unknown') {
    const generic = {
      success: true,
      message: 'If your email needs verification, a verification link has been sent.',
    };
    const [byUser, byIp] = await Promise.all([
      this.rateLimit.consume(`email-verify-user:${userId}`, 3, RESET_WINDOW_SECONDS),
      this.rateLimit.consume(`email-verify-ip:${ip || 'unknown'}`, 10, RESET_WINDOW_SECONDS),
    ]);
    if (!byUser.allowed || !byIp.allowed) {
      throw new HttpException(
        'Too many verification requests. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { advocateProfile: true },
    });
    if (!user || !user.isActive || user.deletedAt) return generic;
    if (user.isEmailVerified) {
      return {
        success: true,
        alreadyVerified: true,
        message: 'This email address is already verified.',
      };
    }

    const token = randomBytes(32).toString('hex');
    const hashed = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_HOURS * 60 * 60 * 1000);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerifyToken: hashed, emailVerifyExpiry: expiresAt },
    });

    const baseUrl = String(
      process.env.FRONTEND_URL || this.config.get('FRONTEND_URL') || 'https://localhost',
    ).replace(/\/+$/, '');
    const verifyUrl = `${baseUrl}/auth/verify-email?token=${encodeURIComponent(token)}`;
    const delivery = await this.email.sendEmailVerification({
      to: user.email,
      name: user.advocateProfile?.name,
      verifyUrl,
      expiresInHours: EMAIL_VERIFY_HOURS,
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'EMAIL_VERIFICATION_REQUESTED',
          entity: 'User',
          entityId: user.id,
          newValues: JSON.stringify({ ip, emailDelivered: delivery.sent }).slice(0, 4000),
        },
      });
    } catch {
      // Never fail the request because of audit logging.
    }

    const response: any = {
      ...generic,
      expiresInHours: EMAIL_VERIFY_HOURS,
      emailConfigured: delivery.sent,
    };
    if (!delivery.sent) {
      response.message =
        'Email delivery is not configured on this server. No verification email was sent.';
    }
    if (process.env.NODE_ENV !== 'production') {
      response.devToken = token;
    }
    return response;
  }

  async verifyEmail(token: string, ip = 'unknown') {
    const attempt = await this.rateLimit.consume(
      `email-verify-submit:${ip || 'unknown'}`,
      10,
      RESET_WINDOW_SECONDS,
    );
    if (!attempt.allowed) {
      throw new HttpException(
        'Too many verification attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!token) throw new BadRequestException('Verification token is required');

    const hashed = createHash('sha256').update(String(token)).digest('hex');
    const user = await this.prisma.user.findFirst({
      where: {
        emailVerifyToken: hashed,
        emailVerifyExpiry: { gt: new Date() },
        isActive: true,
        deletedAt: null,
      },
    });
    if (!user) {
      throw new BadRequestException('This verification link is invalid or has expired');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerifyToken: null,
        emailVerifyExpiry: null,
      },
    });
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'EMAIL_VERIFIED',
          entity: 'User',
          entityId: user.id,
          newValues: JSON.stringify({ ip }).slice(0, 4000),
        },
      });
    } catch {
      // ignore
    }
    return { success: true, message: 'Email address verified.' };
  }

  async emailVerificationStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        isEmailVerified: true,
        emailVerifiedAt: true,
        emailVerifyExpiry: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    const smtpConfigured = this.email.isConfigured();
    return {
      email: user.email,
      isEmailVerified: user.isEmailVerified,
      emailVerifiedAt: user.emailVerifiedAt,
      verificationPending: Boolean(
        user.emailVerifyExpiry && new Date(user.emailVerifyExpiry) > new Date(),
      ),
      emailConfigured: smtpConfigured,
      status: user.isEmailVerified
        ? 'verified'
        : smtpConfigured
          ? 'unverified'
          : 'unverified_email_not_configured',
      message: user.isEmailVerified
        ? 'Your email address is verified.'
        : smtpConfigured
          ? 'Your email address has not been verified yet.'
          : 'Email delivery (SMTP) is not configured on this server, so verification email cannot be sent.',
    };
  }

  /**
   * Administrator status is derived from the database role only. The old
   * ADMIN_EMAILS allowlist is no longer an authorization source: it must never
   * be possible to promote an account by editing an email address.
   */
  isAdminUser(user: any) {
    const role = String(user?.role || '').toUpperCase();
    return role === 'ADMIN' || role === 'SUPER_ADMIN';
  }

  private async generateTokens(userId: string, email: string, role: string, sessionVersion = 0) {
    const payload = { sub: userId, email, role, sessionVersion };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.config.get('JWT_SECRET'),
        expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private sanitizeUser(user: any) {
    const {
      passwordHash,
      refreshToken,
      mfaSecret,
      mfaPendingSecret,
      resetPasswordToken,
      resetPasswordExpiry,
      emailVerifyToken,
      emailVerifyExpiry,
      ...safe
    } = user;
    return { ...safe, isAdmin: this.isAdminUser(user) };
  }
}

