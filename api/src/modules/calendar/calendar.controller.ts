import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { CalendarService } from './calendar.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('calendar')
export class CalendarController {
  constructor(private calendarService: CalendarService) {}
  @Get() findAll(@Req() req: any, @Query() q: any) { return this.calendarService.findAll(req.user.id, q); }
  @Post() create(@Req() req: any, @Body() dto: any) { return this.calendarService.create(req.user.id, dto); }
  @Put(':id') update(@Req() req: any, @Param('id') id: string, @Body() dto: any) { return this.calendarService.update(req.user.id, id, dto); }
  @Delete(':id') @HttpCode(HttpStatus.NO_CONTENT) remove(@Req() req: any, @Param('id') id: string) { return this.calendarService.remove(req.user.id, id); }
}

