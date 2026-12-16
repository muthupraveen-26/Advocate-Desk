import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../documents/admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { FontsService } from './fonts.service';

@Controller('fonts')
@UseGuards(JwtAuthGuard)
export class FontsController {
  constructor(private fonts: FontsService) {}

  @Get()
  list() {
    return this.fonts.list();
  }

  @Get('status')
  status() {
    return this.fonts.status();
  }
}

@Controller('admin/fonts')
@UseGuards(JwtAuthGuard, AdminGuard)
@RequireAdminPermissions('templates.manage')
export class AdminFontsController {
  constructor(private fonts: FontsService) {}

  @Get()
  async list() {
    return this.fonts.list();
  }

  @Get('status')
  status() {
    return this.fonts.status();
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } }),
  )
  upload(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.fonts.upload(req.user.userId, file, body);
  }

  @Patch(':id')
  setActive(@Param('id') id: string, @Body() body: any) {
    return this.fonts.setActive(id, body.isActive === true || body.isActive === 'true');
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.fonts.remove(id);
  }
}
