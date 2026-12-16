import { Controller, Get, Put, Post, Body, UseGuards, Req, UseInterceptors, UploadedFile, Ip } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('profile')
  getProfile(@Req() req: any) { return this.usersService.getProfile(req.user.userId); }

  @Put('profile')
  updateProfile(@Req() req: any, @Body() dto: any) { return this.usersService.updateProfile(req.user.userId, dto); }

  @Put('settings')
  updateSettings(@Req() req: any, @Body() dto: any) { return this.usersService.updateSettings(req.user.userId, dto); }

  @Put('change-password')
  changePassword(@Req() req: any, @Body() dto: any, @Ip() ip: string) {
    return this.usersService.changePassword(req.user.userId, dto, ip);
  }

  @Post('photo')
  @UseInterceptors(FileInterceptor('photo', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadPhoto(@Req() req: any, @UploadedFile() file: Express.Multer.File) {
    return this.usersService.uploadPhoto(req.user.userId, file);
  }
}

