import { Controller, Get, Post, Put, Patch, Body, Param, UseGuards, Req } from '@nestjs/common';
import { StaffService } from './staff.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('staff')
export class StaffController {
  constructor(private staffService: StaffService) {}
  @Post() create(@Req() req: any, @Body() dto: any) { return this.staffService.create(req.user.id, dto); }
  @Get() findAll(@Req() req: any) { return this.staffService.findAll(req.user.id); }
  @Put(':id/permissions') updatePermissions(@Req() req: any, @Param('id') id: string, @Body() dto: any) { return this.staffService.updatePermissions(req.user.id, id, dto.permissions); }
  @Patch(':id/deactivate') deactivate(@Req() req: any, @Param('id') id: string) { return this.staffService.deactivate(req.user.id, id); }
}

