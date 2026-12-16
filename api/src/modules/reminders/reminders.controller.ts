import { Controller, Get, Post, Patch, Body, Param, UseGuards, Req } from '@nestjs/common';
import { RemindersService } from './reminders.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('reminders')
export class RemindersController {
  constructor(private remindersService: RemindersService) {}

  @Post()
  create(@Req() req: any, @Body() dto: any) {
    return this.remindersService.create(req.user.id, dto);
  }

  @Get()
  findAll(@Req() req: any) {
    return this.remindersService.findAll(req.user.id);
  }

  @Patch(':id/cancel')
  cancel(@Req() req: any, @Param('id') id: string) {
    return this.remindersService.cancel(req.user.id, id);
  }
}

