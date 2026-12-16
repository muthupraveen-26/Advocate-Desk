import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

type VerifyState = {
  checkedAt: number;
  connected: boolean;
  error: string | null;
};

const VERIFY_CACHE_MS = 60_000;

/**
 * Transactional email delivery over SMTP.
 *
 * Credentials are read from the server environment only. Nothing here is ever
 * returned to the browser — status() exposes booleans and sanitised error text.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private transporterKey = '';
  private verifyState: VerifyState = { checkedAt: 0, connected: false, error: null };

  get host() {
    return String(process.env.SMTP_HOST || '').trim();
  }

  get port() {
    return Number(process.env.SMTP_PORT || 587);
  }

  get user() {
    return String(process.env.SMTP_USER || '').trim();
  }

  get password() {
    // SMTP_PASSWORD is the documented name; SMTP_PASS is supported for
    // backwards compatibility with existing deployments.
    return String(process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '').trim();
  }

  get fromEmail() {
    return String(process.env.SMTP_FROM_EMAIL || process.env.EMAIL_FROM || '').trim();
  }

  get fromName() {
    return String(process.env.SMTP_FROM_NAME || 'Advocate Desk').trim();
  }

  /**
   * An unauthenticated relay must be opted into explicitly. Without this,
   * an empty SMTP_USER/SMTP_PASSWORD would let nodemailer perform a bare
   * handshake against a relay and incorrectly report the provider as healthy.
   */
  private allowsUnauthenticatedRelay(): boolean {
    return /^(1|true|yes)$/i.test(String(process.env.SMTP_ALLOW_UNAUTHENTICATED || '').trim());
  }

  isConfigured(): boolean {
    const hasAuth = Boolean(this.user && this.password);
    return Boolean(this.host && this.port && this.fromEmail && (hasAuth || this.allowsUnauthenticatedRelay()));
  }

  private key() {
    return `${this.host}:${this.port}:${this.user}:${this.fromEmail}`;
  }

  private getTransporter(): nodemailer.Transporter {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and SMTP_FROM_EMAIL in the API environment.',
      );
    }
    const currentKey = this.key();
    if (this.transporter && this.transporterKey === currentKey) return this.transporter;

    this.transporter = nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.port === 465,
      requireTLS: this.port === 587,
      auth: this.user ? { user: this.user, pass: this.password } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      tls: { minVersion: 'TLSv1.2' },
    });
    this.transporterKey = currentKey;
    this.verifyState = { checkedAt: 0, connected: false, error: null };
    return this.transporter;
  }

  /** Performs a real SMTP handshake (not just an env-var presence check). */
  async verifyConnection(force = false): Promise<VerifyState> {
    if (!this.isConfigured()) {
      return {
        checkedAt: Date.now(),
        connected: false,
        error: this.host
          ? 'SMTP_HOST is set but SMTP_USER/SMTP_PASSWORD are missing (or set SMTP_ALLOW_UNAUTHENTICATED=true for a trusted relay).'
          : 'SMTP credentials are not configured',
      };
    }
    const now = Date.now();
    if (!force && now - this.verifyState.checkedAt < VERIFY_CACHE_MS) {
      return this.verifyState;
    }
    try {
      await this.getTransporter().verify();
      this.verifyState = { checkedAt: now, connected: true, error: null };
    } catch (error: any) {
      this.verifyState = {
        checkedAt: now,
        connected: false,
        // Nodemailer errors may include server responses; strip credentials.
        error: this.sanitizeError(error),
      };
      this.logger.warn(`SMTP verification failed: ${this.verifyState.error}`);
    }
    return this.verifyState;
  }

  async sendPasswordReset(options: {
    to: string;
    name?: string;
    resetUrl: string;
    expiresInMinutes: number;
    audience: 'admin' | 'advocate';
  }): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) {
      return { sent: false, reason: 'Email delivery is not configured' };
    }
    const label = options.audience === 'admin' ? 'Administrator' : 'Advocate Desk';
    const subject =
      options.audience === 'admin'
        ? 'Advocate Desk administrator password reset'
        : 'Reset your Advocate Desk password';
    const greeting = options.name ? `Dear ${this.escapeHtml(options.name)},` : 'Hello,';
    const safeUrl = this.escapeHtml(options.resetUrl);
    const text = [
      `${options.name ? `Dear ${options.name},` : 'Hello,'}`,
      '',
      `A password reset was requested for your ${label} account.`,
      `Open this link to choose a new password (valid for ${options.expiresInMinutes} minutes):`,
      options.resetUrl,
      '',
      'If you did not request this, ignore this email. Your password will not change.',
      '',
      'Advocate Desk',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2937">
        <h2 style="color:#8a6d2f;margin:0 0 16px">Advocate Desk</h2>
        <p>${greeting}</p>
        <p>A password reset was requested for your ${label} account.</p>
        <p style="margin:24px 0">
          <a href="${safeUrl}" style="background:#c5a15b;color:#111;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600">
            Choose a new password
          </a>
        </p>
        <p style="font-size:13px;color:#6b7280">This link is valid for ${options.expiresInMinutes} minutes and can be used only once.</p>
        <p style="font-size:13px;color:#6b7280">If you did not request this, ignore this email. Your password will not change.</p>
        <p style="font-size:12px;color:#9ca3af;word-break:break-all">${safeUrl}</p>
      </div>`;

    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to: options.to,
        subject,
        text,
        html,
      });
      this.logger.log(`Password reset email accepted for delivery (${options.audience}), messageId=${info.messageId || 'n/a'}`);
      return { sent: true };
    } catch (error: any) {
      const reason = this.sanitizeError(error);
      this.logger.error(`Password reset email delivery failed: ${reason}`);
      return { sent: false, reason };
    }
  }

  async sendTestEmail(to: string): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) return { sent: false, reason: 'Email delivery is not configured' };
    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to,
        subject: 'Advocate Desk SMTP test',
        text: 'This is a test message confirming Advocate Desk can deliver transactional email.',
      });
      return { sent: Boolean(info.accepted?.length || info.messageId) };
    } catch (error: any) {
      return { sent: false, reason: this.sanitizeError(error) };
    }
  }

  /**
   * Phase 6 — email verification link. Tokens are generated and hashed by the
   * API; this method only renders and delivers the message.
   */
  async sendEmailVerification(options: {
    to: string;
    name?: string | null;
    verifyUrl: string;
    expiresInHours: number;
  }): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) {
      return { sent: false, reason: 'Email delivery is not configured' };
    }
    const greeting = options.name ? `Dear ${this.escapeHtml(options.name)},` : 'Hello,';
    const safeUrl = this.escapeHtml(options.verifyUrl);
    const text = [
      options.name ? `Dear ${options.name},` : 'Hello,',
      '',
      'Confirm the email address for your Advocate Desk account by opening this link:',
      options.verifyUrl,
      '',
      `This link is valid for ${options.expiresInHours} hours and can be used once.`,
      'If you did not request this, you can ignore this email.',
      '',
      'Advocate Desk',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2937">
        <h2 style="color:#8a6d2f;margin:0 0 16px">Advocate Desk</h2>
        <p>${greeting}</p>
        <p>Confirm the email address for your Advocate Desk account.</p>
        <p style="margin:24px 0">
          <a href="${safeUrl}" style="background:#c5a15b;color:#111;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600">
            Verify email address
          </a>
        </p>
        <p style="font-size:13px;color:#6b7280">This link is valid for ${options.expiresInHours} hours and can be used once.</p>
        <p style="font-size:12px;color:#9ca3af;word-break:break-all">${safeUrl}</p>
      </div>`;
    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to: options.to,
        subject: 'Verify your Advocate Desk email address',
        text,
        html,
      });
      return { sent: Boolean(info.accepted?.length || info.messageId) };
    } catch (error: any) {
      return { sent: false, reason: this.sanitizeError(error) };
    }
  }

  /**
   * Future-ready Email OTP delivery. Only invoked when EMAIL_OTP_ENABLED is
   * true and a provider is configured. The raw code is never logged.
   */
  async sendOtpCode(options: {
    to: string;
    name?: string | null;
    code: string;
    expiresInMinutes: number;
  }): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) {
      return { sent: false, reason: 'Email delivery is not configured' };
    }
    const greeting = options.name ? `Dear ${this.escapeHtml(options.name)},` : 'Hello,';
    const safeCode = this.escapeHtml(options.code);
    const text = [
      options.name ? `Dear ${options.name},` : 'Hello,',
      '',
      `Your Advocate Desk verification code is: ${options.code}`,
      `It expires in ${options.expiresInMinutes} minutes and can be used once.`,
      'If you did not request this code, ignore this email.',
      '',
      'Advocate Desk',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2937">
        <h2 style="color:#8a6d2f;margin:0 0 16px">Advocate Desk</h2>
        <p>${greeting}</p>
        <p>Your verification code is:</p>
        <p style="font-size:30px;letter-spacing:8px;font-weight:700;color:#0b1b2b;margin:16px 0">${safeCode}</p>
        <p style="font-size:13px;color:#6b7280">Expires in ${options.expiresInMinutes} minutes. Single use only.</p>
      </div>`;
    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to: options.to,
        subject: 'Your Advocate Desk verification code',
        text,
        html,
      });
      return { sent: Boolean(info.accepted?.length || info.messageId) };
    } catch (error: any) {
      return { sent: false, reason: this.sanitizeError(error) };
    }
  }

  /**
   * Operational notification to the configured administrator address(es) when
   * an advocate submits a refund request. Returns an honest delivery result;
   * the caller stores the reason when email is not configured or fails.
   */
  async sendRefundRequestNotice(
    to: string,
    details: {
      advocateName: string;
      advocateCode?: string | null;
      templateName?: string | null;
      amountLabel: string;
      reason: string;
      paymentId?: string | null;
      orderId?: string | null;
      requestId: string;
    },
  ): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) return { sent: false, reason: 'Email delivery is not configured' };
    if (!to) return { sent: false, reason: 'No administrator notification email is configured' };
    const subject = `Refund request received — ${details.advocateCode || details.advocateName}`;
    const text = [
      'A new refund request has been submitted in Advocate Desk.',
      '',
      `Advocate: ${details.advocateName}${details.advocateCode ? ` (${details.advocateCode})` : ''}`,
      `Template: ${details.templateName || '—'}`,
      `Payment amount: ${details.amountLabel}`,
      `Razorpay Payment ID: ${details.paymentId || '—'}`,
      `Order reference: ${details.orderId || '—'}`,
      `Reason: ${details.reason}`,
      `Request ID: ${details.requestId}`,
      '',
      'Review the request in Admin Portal → Refund Management.',
    ].join('\n');
    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to,
        subject,
        text,
      });
      return { sent: Boolean(info.accepted?.length || info.messageId) };
    } catch (error: any) {
      return { sent: false, reason: this.sanitizeError(error) };
    }
  }

  /** Notify an advocate about a refund review or gateway outcome. */
  async sendRefundStatusNotice(
    to: string,
    details: {
      name?: string | null;
      templateName?: string | null;
      amountLabel: string;
      status: string;
      note?: string | null;
      requestId: string;
    },
  ): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isConfigured()) return { sent: false, reason: 'Email delivery is not configured' };
    if (!to) return { sent: false, reason: 'Advocate email address is unavailable' };
    const subject = `Refund ${details.status.toLowerCase()} — Advocate Desk`;
    const text = [
      `${details.name ? `Dear ${details.name},` : 'Hello,'}`,
      '',
      `Your refund request for ${details.templateName || 'your purchase'} (${details.amountLabel}) is now ${details.status}.`,
      details.note ? `Administrator note: ${details.note}` : '',
      `Request ID: ${details.requestId}`,
      '',
      'You can view the latest status in Advocate Desk → My Purchases.',
      '',
      'Advocate Desk',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      const info = await this.getTransporter().sendMail({
        from: `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`,
        to,
        subject,
        text,
      });
      return { sent: Boolean(info.accepted?.length || info.messageId) };
    } catch (error: any) {
      return { sent: false, reason: this.sanitizeError(error) };
    }
  }

  private sanitizeError(error: any): string {
    const raw = String(error?.message || error || 'Unknown email error');
    return raw
      .replace(/pass(word)?[=:]\s*\S+/gi, 'password=***')
      .replace(/auth[^ ]*\s+\S+/gi, 'auth ***')
      .slice(0, 300);
  }

  private escapeHtml(input: string): string {
    return String(input)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}