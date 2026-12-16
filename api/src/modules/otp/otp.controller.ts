import { Body, Controller, Get, HttpCode, HttpStatus, Ip, Post } from '@nestjs/common';
import { OtpService } from './otp.service';

/**
 * Public, rate-limited OTP endpoints. Every endpoint reports "disabled" while
 * EMAIL_OTP_ENABLED is false; no codes are generated and no email is sent.
 */
@Controller('auth/otp')
export class OtpController {
  constructor(private otp: OtpService) {}

  @Get('status')
  status() {
    return this.otp.status();
  }

  @Post('request')
  @HttpCode(HttpStatus.OK)
  request(@Body() body: any, @Ip() ip: string) {
    return this.otp.requestCode(body?.email, ip);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(@Body() body: any, @Ip() ip: string) {
    return this.otp.verifyCode(body?.email, body?.code, ip);
  }
}
