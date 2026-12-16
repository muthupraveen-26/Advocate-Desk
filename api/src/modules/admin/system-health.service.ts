import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { EmailService } from '../email/email.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { DocumentPaymentsService } from '../documents/document-payments.service';
import { OtpConfig } from '../otp/otp.config';

export type HealthRow = {
  key: string;
  label: string;
  status: string;
  ok: boolean;
  detail: string;
};

/**
 * Administrator-only system health. Every third-party status is based on a
 * real connection/API probe wherever one is available — never on the mere
 * presence of an environment variable.
 */
@Injectable()
export class SystemHealthService {
  private readonly logger = new Logger(SystemHealthService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private email: EmailService,
    private rateLimit: RateLimitService,
    private payments: DocumentPaymentsService,
    private otpConfig: OtpConfig,
  ) {}

  async report(req: any) {
    const microphoneHttps = this.isHttpsRequest(req);
    const checks = await Promise.allSettled([
      this.payments.configStatus(),
      this.payments.verifyCredentials(),
      this.payments.webhookStatus(),
      this.email.verifyConnection(),
      this.rateLimit.status(),
      this.storage.checkHealth(),
      this.prisma.$queryRaw`SELECT 1`,
      this.prisma.user.count({ where: { role: 'SUPER_ADMIN', isActive: true, deletedAt: null } }),
      this.prisma.auditLog.findFirst({
        where: {
          action: { in: ['ADMIN_PASSWORD_RESET_COMPLETED', 'ADVOCATE_PASSWORD_RESET_COMPLETED'] },
        },
        orderBy: { createdAt: 'desc' },
        select: { action: true, createdAt: true },
      }),
    ]);

    const pick = <T>(index: number, fallback: T): T =>
      checks[index].status === 'fulfilled' ? ((checks[index] as PromiseFulfilledResult<T>).value) : fallback;

    const config = pick<any>(0, {
      configured: false,
      credentialsPresent: false,
      mode: 'unconfigured',
      warning: 'Configuration check failed',
      message: 'Configuration check failed',
    });
    const razorpay = pick<any>(1, {
      configured: false,
      mode: 'unconfigured',
      connected: false,
      error: 'Could not verify Razorpay',
    });
    const webhooks = pick<any>(2, {
      secretConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
      verified: false,
      verifiedDeliveries: 0,
      failed: 0,
    });
    const smtp = pick<any>(3, { connected: false, error: 'Could not verify SMTP' });
    const redis = pick<any>(4, {
      configured: false,
      connected: false,
      distributed: false,
      error: null,
    });
    const storage = pick<any>(5, { connected: false, type: 'unknown', error: 'Storage probe failed' });
    const dbOk = checks[6].status === 'fulfilled';
    const superAdmins = pick<number>(7, 0);
    const resetTest = pick<any>(8, null);

    const frontendUrl = String(process.env.FRONTEND_URL || '');
    const httpsActive = microphoneHttps || /^https:\/\//i.test(frontendUrl);
    const speechProvider = (process.env.SPEECH_PROVIDER || 'browser-web-speech').trim();

    const rows: HealthRow[] = [
      {
        key: 'razorpay_live',
        label: 'Razorpay Live',
        status:
          razorpay.mode === 'live' && razorpay.connected
            ? 'Configured'
            : razorpay.mode === 'test'
              ? 'Test mode'
              : razorpay.configured
                ? 'Configured, not reachable'
                : 'Missing',
        ok: razorpay.mode === 'live' && razorpay.connected,
        detail:
          razorpay.mode === 'test'
            ? 'Live credentials are required in production. Current mode is test.'
            : razorpay.connected
              ? 'Live credentials verified with the Razorpay API.'
              : razorpay.error || 'Razorpay credentials are not configured.',
      },
      {
        key: 'razorpay_webhooks',
        label: 'Razorpay Webhooks',
        status: webhooks.verified
          ? 'Verified'
          : webhooks.secretConfigured
            ? 'Pending'
            : 'Missing',
        ok: Boolean(webhooks.verified),
        detail: webhooks.verified
          ? `${webhooks.verifiedDeliveries} signature-verified delivery/deliveries received. Endpoint: ${webhooks.endpoint}`
          : webhooks.secretConfigured
            ? 'Webhook secret is configured, but no signature-verified delivery has been received yet.'
            : 'RAZORPAY_WEBHOOK_SECRET is not configured.',
      },
      {
        key: 'super_admin',
        label: 'Super Admin',
        status: superAdmins > 0 ? 'Initialized' : 'Missing',
        ok: superAdmins > 0,
        detail:
          superAdmins > 0
            ? `${superAdmins} active SUPER_ADMIN account(s) verified in the database.`
            : 'No active SUPER_ADMIN exists. Run the one-time bootstrap command.',
      },
      {
        key: 'email',
        label: 'Email Provider',
        status: smtp.connected ? 'Connected' : this.email.isConfigured() ? 'Configured, not connected' : 'Missing',
        ok: Boolean(smtp.connected),
        detail: smtp.connected
          ? 'SMTP handshake verified successfully.'
          : smtp.error || 'SMTP credentials are missing.',
      },
      {
        key: 'email_otp',
        label: 'Email OTP',
        status: this.otpConfig.enabled
          ? this.email.isConfigured()
            ? 'Enabled'
            : 'Enabled, provider missing'
          : 'Disabled',
        ok: !this.otpConfig.enabled || this.email.isConfigured(),
        detail: this.otpConfig.enabled
          ? this.email.isConfigured()
            ? `Email OTP is enabled (${this.otpConfig.expiryMinutes} min expiry, ${this.otpConfig.resendCooldownSeconds}s resend cooldown, ${this.otpConfig.maxAttempts} attempts).`
            : 'EMAIL_OTP_ENABLED is true but SMTP is not configured. OTP requests are rejected.'
          : 'Email OTP is disabled by default. Password sign-in is unaffected and no OTP provider is contacted.',
      },
      {
        key: 'password_reset',
        label: 'Password Reset',
        status: resetTest ? 'Tested' : 'Pending',
        ok: Boolean(resetTest),
        detail: resetTest
          ? `Last completed reset: ${resetTest.action === 'ADMIN_PASSWORD_RESET_COMPLETED' ? 'administrator' : 'advocate'} at ${new Date(resetTest.createdAt).toISOString()}.`
          : 'No completed password reset has been recorded yet.',
      },
      {
        key: 'https',
        label: 'HTTPS',
        status: httpsActive ? 'Active' : 'Missing',
        ok: httpsActive,
        detail: httpsActive
          ? 'The request or configured frontend URL is served over HTTPS.'
          : 'Serve the API and web app over HTTPS. Browser microphone access requires a secure context.',
      },
      {
        key: 'tamil_dictation',
        label: 'Tamil Dictation',
        status: speechProvider === 'disabled' ? 'Unsupported' : 'Browser-dependent',
        ok: speechProvider !== 'disabled',
        detail:
          'ta-IN uses the browser Web Speech API (Chrome/Edge). Actual support is verified in the admin page from the browser itself.',
      },
      {
        key: 'english_dictation',
        label: 'English Dictation',
        status: speechProvider === 'disabled' ? 'Unsupported' : 'Browser-dependent',
        ok: speechProvider !== 'disabled',
        detail:
          'en-IN uses the browser Web Speech API (Chrome/Edge). Actual support is verified in the admin page from the browser itself.',
      },
      {
        key: 'redis',
        label: 'Redis',
        status: redis.connected ? 'Connected' : redis.configured ? 'Disconnected' : 'Missing',
        ok: Boolean(redis.connected),
        detail: redis.connected
          ? 'Redis PING succeeded.'
          : redis.error || 'REDIS_URL is not configured; counters are process-local only.',
      },
      {
        key: 'distributed_rate_limiting',
        label: 'Distributed Rate Limiting',
        status: redis.distributed ? 'Active' : 'Inactive',
        ok: Boolean(redis.distributed),
        detail: redis.distributed
          ? 'Atomic Redis counters are shared across all API instances.'
          : 'Inactive: Redis is unavailable, so only per-instance counters and database lockout apply.',
      },
      {
        key: 'database',
        label: 'Database',
        status: dbOk ? 'Connected' : 'Disconnected',
        ok: dbOk,
        detail: dbOk ? 'Database query succeeded.' : 'Database connection failed.',
      },
      {
        key: 'document_storage',
        label: 'Document Storage',
        status: storage.connected ? 'Connected' : 'Disconnected',
        ok: Boolean(storage.connected),
        detail: storage.connected
          ? `Storage write/read probe succeeded (${storage.type}).`
          : storage.error || 'Storage probe failed.',
      },
    ];

    const summary = {
      ok: rows.filter((row) => row.key !== 'password_reset').every((row) => row.ok),
      readyForProduction: rows
        .filter((row) => row.key !== 'password_reset')
        .every((row) => row.ok),
      checkedAt: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      razorpayMode: config.mode,
      items: rows,
      // Browser-level details used by the UI. No secrets.
      speech: {
        provider: speechProvider,
        languages: [
          { code: 'ta-IN', label: 'Tamil (India)' },
          { code: 'en-IN', label: 'English (India)' },
        ],
        secureContextRequired: true,
        recommendedBrowsers: ['Google Chrome', 'Microsoft Edge'],
      },
    };
    return summary;
  }

  private isHttpsRequest(req: any): boolean {
    if (!req) return false;
    if (req.secure) return true;
    const proto = String(req.headers?.['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return proto === 'https';
  }
}