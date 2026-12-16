import { Global, Module } from '@nestjs/common';
import { OtpConfig } from './otp.config';
import { OtpController } from './otp.controller';
import { OtpService } from './otp.service';
import { OTP_EMAIL_PROVIDER, SmtpOtpEmailProvider } from './email-delivery.provider';

/**
 * Future-ready Email OTP. Global so other modules (system health) can report
 * the disabled/enabled state without re-importing the module. Nothing is sent
 * unless EMAIL_OTP_ENABLED=true and SMTP is configured.
 */
@Global()
@Module({
  controllers: [OtpController],
  providers: [
    OtpConfig,
    OtpService,
    SmtpOtpEmailProvider,
    { provide: OTP_EMAIL_PROVIDER, useExisting: SmtpOtpEmailProvider },
  ],
  exports: [OtpConfig, OtpService],
})
export class OtpModule {}
