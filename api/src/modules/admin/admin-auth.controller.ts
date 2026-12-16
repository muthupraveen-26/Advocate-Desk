import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RefreshTokenGuard } from '../auth/guards/refresh-token.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AdminAuthService } from './admin-auth.service';

/**
 * Dedicated administrator authentication. These routes are intentionally
 * separate from the advocate /auth routes: the admin portal has its own
 * sign-in page, rate limiting, lockout, MFA and audit trail, and only issues
 * tokens to accounts that hold an administrator role.
 */
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body() body: any,
    @Ip() ip: string,
    @Req() req: any,
  ) {
    return this.auth.login(body, { ip, userAgent: req.headers?.['user-agent'] });
  }

  @Post('refresh')
  @UseGuards(RefreshTokenGuard)
  @HttpCode(HttpStatus.OK)
  refresh(@Req() req: any) {
    return this.auth.refresh(
      req.user.userId,
      req.user.refreshToken,
      req.user.sessionVersion,
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, AdminGuard)
  me(@Req() req: any) {
    return this.auth.me(req.user.userId);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @HttpCode(HttpStatus.OK)
  logout(@Req() req: any) {
    return this.auth.logout(req.user.userId);
  }

  @Post('mfa/setup')
  @UseGuards(JwtAuthGuard, AdminGuard)
  setupMfa(@Req() req: any) {
    return this.auth.setupMfa(req.user.userId);
  }

  @Post('mfa/enable')
  @UseGuards(JwtAuthGuard, AdminGuard)
  enableMfa(@Req() req: any, @Body() body: any) {
    return this.auth.enableMfa(req.user.userId, body?.code);
  }

  @Post('mfa/disable')
  @UseGuards(JwtAuthGuard, AdminGuard)
  disableMfa(@Req() req: any, @Body() body: any) {
    return this.auth.disableMfa(req.user.userId, body?.password, body?.code);
  }

  @Post('password/change')
  @UseGuards(JwtAuthGuard, AdminGuard)
  changePassword(@Req() req: any, @Body() body: any) {
    return this.auth.changePassword(
      req.user.userId,
      body?.currentPassword,
      body?.newPassword,
    );
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() body: any, @Ip() ip: string) {
    return this.auth.requestPasswordReset(body?.email, ip);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() body: any, @Ip() ip: string) {
    return this.auth.resetPassword(body?.token, body?.newPassword, ip);
  }
}
