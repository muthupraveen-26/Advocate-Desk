import { Injectable } from '@nestjs/common';
import { EmailService } from '../email/email.service';

export const OTP_EMAIL_PROVIDER = 'OTP_EMAIL_PROVIDER';

export type OtpEmailMessage = {
  to: string;
  name?: string | null;
  code: string;
  expiresInMinutes: number;
};

export type OtpDeliveryResult = { sent: boolean; reason?: string };

/**
 * Delivery abstraction for future Email OTP integration.
 *
 * To add a paid or API-based provider later, implement this interface and bind
 * it to OTP_EMAIL_PROVIDER in OtpModule. The OTP generation, hashing, expiry,
 * cooldown, attempt limiting and single-use rules stay unchanged.
 */
export interface OtpEmailProvider {
  readonly name: string;
  isConfigured(): boolean;
  send(message: OtpEmailMessage): Promise<OtpDeliveryResult>;
}

/** Current provider: the existing transactional SMTP infrastructure. */
@Injectable()
export class SmtpOtpEmailProvider implements OtpEmailProvider {
  readonly name = 'smtp';

  constructor(private email: EmailService) {}

  isConfigured(): boolean {
    return this.email.isConfigured();
  }

  send(message: OtpEmailMessage): Promise<OtpDeliveryResult> {
    return this.email.sendOtpCode(message);
  }
}
