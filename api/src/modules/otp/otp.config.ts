import { Injectable } from '@nestjs/common';

function flag(value: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test(String(value || '').trim());
}

function clampInt(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(String(value ?? '').trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

/**
 * Server-side Email OTP configuration.
 *
 * Defaults keep OTP disabled. Nothing here is read from the browser, and no
 * provider is contacted unless EMAIL_OTP_ENABLED=true AND the SMTP transport is
 * actually configured.
 */
@Injectable()
export class OtpConfig {
  /** EMAIL_OTP_ENABLED=false by default, as required by Phase 6. */
  get enabled(): boolean {
    return flag(process.env.EMAIL_OTP_ENABLED);
  }

  get expiryMinutes(): number {
    return clampInt(process.env.EMAIL_OTP_EXPIRY_MINUTES, 10, 1, 60);
  }

  get resendCooldownSeconds(): number {
    return clampInt(process.env.EMAIL_OTP_RESEND_COOLDOWN_SECONDS, 60, 10, 3600);
  }

  get maxAttempts(): number {
    return clampInt(process.env.EMAIL_OTP_MAX_ATTEMPTS, 5, 1, 20);
  }

  get purpose(): string {
    return String(process.env.EMAIL_OTP_PURPOSE || 'LOGIN').trim().toUpperCase();
  }

  /** Only for HMAC hashing. Never returned to clients or written to logs. */
  get hashSecret(): string {
    return String(process.env.EMAIL_OTP_HASH_SECRET || process.env.JWT_SECRET || '').trim();
  }

  get hasHashSecret(): boolean {
    return this.hashSecret.length >= 32;
  }
}
