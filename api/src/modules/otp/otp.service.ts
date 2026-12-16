import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { OtpConfig } from './otp.config';
import { OTP_EMAIL_PROVIDER, OtpEmailProvider } from './email-delivery.provider';

const OTP_RATE_WINDOW_SECONDS = 15 * 60;
const GENERIC_REQUEST_MESSAGE =
  'If an account exists for that email, a verification code has been sent.';

/**
 * Future-ready Email OTP service.
 *
 * The whole module is inert unless EMAIL_OTP_ENABLED is explicitly true AND a
 * delivery provider is configured. Codes are generated with a CSPRNG, stored
 * only as an HMAC-SHA256 digest, single-use, time-limited and attempt-limited.
 * Raw codes are never persisted, logged or returned by the API.
 */
@Injectable()
export class OtpService {
  constructor(
    private prisma: PrismaService,
    private config: OtpConfig,
    private rateLimit: RateLimitService,
    @Inject(OTP_EMAIL_PROVIDER) private provider: OtpEmailProvider,
  ) {}

  status() {
    const enabled = this.config.enabled;
    const configured = this.provider.isConfigured();
    const hashSecretReady = this.config.hasHashSecret;
    const active = enabled && configured && hashSecretReady;
    return {
      enabled,
      configured,
      active,
      provider: this.provider.name,
      expiryMinutes: this.config.expiryMinutes,
      resendCooldownSeconds: this.config.resendCooldownSeconds,
      maxAttempts: this.config.maxAttempts,
      mode: active ? 'enabled' : 'disabled',
      message: active
        ? 'Email OTP is enabled server-side.'
        : !enabled
          ? 'Email OTP is disabled. Password sign-in is unaffected.'
          : !configured
            ? 'Email OTP is enabled but no email provider is configured; OTP requests are rejected.'
            : 'Email OTP is enabled but EMAIL_OTP_HASH_SECRET is not configured; OTP requests are rejected.',
    };
  }

  private assertOperational() {
    if (!this.config.enabled) {
      throw new ServiceUnavailableException('Email OTP is not enabled on this server.');
    }
    if (!this.config.hasHashSecret) {
      throw new ServiceUnavailableException('Email OTP is not fully configured.');
    }
    if (!this.provider.isConfigured()) {
      throw new ServiceUnavailableException('Email OTP delivery is not configured.');
    }
  }

  private digest(email: string, purpose: string, code: string): string {
    return createHmac('sha256', this.config.hashSecret)
      .update(`${email}:${purpose}:${code}`)
      .digest('hex');
  }

  private generateCode(): string {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  private normalizeEmail(input: string): string {
    return String(input || '').trim().toLowerCase();
  }

  /**
   * Issue a code. The response is identical whether or not the account exists,
   * so the endpoint cannot be used to enumerate registered emails.
   */
  async requestCode(emailInput: string, ip = 'unknown') {
    this.assertOperational();
    const email = this.normalizeEmail(emailInput);
    const generic = {
      success: true,
      message: GENERIC_REQUEST_MESSAGE,
      expiresInMinutes: this.config.expiryMinutes,
      resendAfterSeconds: this.config.resendCooldownSeconds,
    };
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return generic;

    const [byEmail, byIp] = await Promise.all([
      this.rateLimit.consume(`otp-request-email:${email}`, 5, OTP_RATE_WINDOW_SECONDS),
      this.rateLimit.consume(`otp-request-ip:${ip || 'unknown'}`, 20, OTP_RATE_WINDOW_SECONDS),
    ]);
    if (!byEmail.allowed || !byIp.allowed) {
      throw new HttpException(
        'Too many verification code requests. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { advocateProfile: true },
    });
    if (!user || !user.isActive || user.deletedAt) return generic;

    const now = Date.now();
    const latest = await this.prisma.emailOtp.findFirst({
      where: { email, purpose: this.config.purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (latest) {
      const elapsed = (now - new Date(latest.lastSentAt).getTime()) / 1000;
      if (elapsed < this.config.resendCooldownSeconds) {
        // Cooldown is intentionally reported generically.
        return generic;
      }
    }

    const code = this.generateCode();
    const expiresAt = new Date(now + this.config.expiryMinutes * 60 * 1000);

    // Supersede any previous unconsumed code for this email/purpose.
    await this.prisma.emailOtp.updateMany({
      where: { email, purpose: this.config.purpose, consumedAt: null },
      data: { consumedAt: new Date(now) },
    });
    await this.prisma.emailOtp.create({
      data: {
        email,
        userId: user.id,
        purpose: this.config.purpose,
        codeHash: this.digest(email, this.config.purpose, code),
        expiresAt,
        maxAttempts: this.config.maxAttempts,
        lastSentAt: new Date(now),
      },
    });

    const delivery = await this.provider.send({
      to: user.email,
      name: user.advocateProfile?.name,
      code,
      expiresInMinutes: this.config.expiryMinutes,
    });
    if (!delivery.sent) {
      // Do not leave an undeliverable challenge behind.
      await this.prisma.emailOtp.updateMany({
        where: { email, purpose: this.config.purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      throw new ServiceUnavailableException('Verification code could not be delivered.');
    }
    return generic;
  }

  /**
   * Verify a code. A single generic failure message is used for unknown emails,
   * expired codes, superseded codes and wrong codes alike.
   */
  async verifyCode(emailInput: string, codeInput: string, ip = 'unknown') {
    this.assertOperational();
    const email = this.normalizeEmail(emailInput);
    const code = String(codeInput || '').trim();
    const invalid = new BadRequestException('The verification code is invalid or has expired.');

    const [byEmail, byIp] = await Promise.all([
      this.rateLimit.consume(`otp-verify-email:${email || 'empty'}`, 10, OTP_RATE_WINDOW_SECONDS),
      this.rateLimit.consume(`otp-verify-ip:${ip || 'unknown'}`, 30, OTP_RATE_WINDOW_SECONDS),
    ]);
    if (!byEmail.allowed || !byIp.allowed) {
      throw new HttpException(
        'Too many verification attempts. Please wait a few minutes and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!/^\d{6}$/.test(code)) throw invalid;

    const record = await this.prisma.emailOtp.findFirst({
      where: {
        email,
        purpose: this.config.purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) throw invalid;
    if (record.attempts >= record.maxAttempts) {
      await this.prisma.emailOtp.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      });
      throw invalid;
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(this.digest(email, record.purpose, code), 'hex');
    const matches =
      expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!matches) {
      const attempts = record.attempts + 1;
      await this.prisma.emailOtp.update({
        where: { id: record.id },
        data: {
          attempts,
          consumedAt: attempts >= record.maxAttempts ? new Date() : null,
        },
      });
      throw invalid;
    }

    await this.prisma.emailOtp.update({
      where: { id: record.id },
      data: { consumedAt: new Date(), attempts: record.attempts + 1 },
    });
    await this.prisma.user.updateMany({
      where: { email, deletedAt: null },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
    return { success: true, message: 'Verification code accepted.' };
  }
}
