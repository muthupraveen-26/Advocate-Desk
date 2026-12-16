import { Controller, Post, Body, UseGuards, Get, Req, HttpCode, HttpStatus, Ip } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RefreshTokenGuard } from './guards/refresh-token.guard';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() body: any, @Ip() ip: string) {
    return this.authService.requestPasswordReset(body?.email, ip);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() body: any, @Ip() ip: string) {
    return this.authService.resetPassword(body?.token, body?.newPassword, ip);
  }

  @Post('password/create')
  @HttpCode(HttpStatus.OK)
  createPassword(@Body() body: any, @Ip() ip: string) {
    return this.authService.createPassword(
      body?.token,
      body?.newPassword,
      body?.confirmPassword ?? body?.newPassword,
      ip,
    );
  }

  @Post('email/verification/request')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  requestEmailVerification(@Req() req: any, @Ip() ip: string) {
    return this.authService.requestEmailVerification(req.user.userId, ip);
  }

  @Post('email/verification/verify')
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() body: any, @Ip() ip: string) {
    return this.authService.verifyEmail(body?.token, ip);
  }

  @Get('email/verification/status')
  @UseGuards(JwtAuthGuard)
  emailVerificationStatus(@Req() req: any) {
    return this.authService.emailVerificationStatus(req.user.userId);
  }

  @Post('refresh')
  @UseGuards(RefreshTokenGuard)
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: any) {
    return this.authService.refreshTokens(
      req.user.id,
      req.user.refreshToken,
      req.user.sessionVersion,
    );
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: any) {
    return this.authService.logout(req.user.userId);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@Req() req: any) {
    return this.authService.validateUser(req.user.userId);
  }
}

