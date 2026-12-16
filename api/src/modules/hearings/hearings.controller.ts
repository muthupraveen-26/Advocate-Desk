import { Controller, Get, Post, Put, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { HearingsService } from './hearings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('hearings')
export class HearingsController {
  constructor(private hearingsService: HearingsService) {}

  @Post()
  create(@Req() req: any, @Body() dto: any) {
    return this.hearingsService.create(req.user.id, dto);
  }

  @Get()
  findAll(@Req() req: any, @Query() query: any) {
    return this.hearingsService.findAll(req.user.id, query);
  }

  @Get('case/:caseId')
  findByCase(@Req() req: any, @Param('caseId') caseId: string) {
    return this.hearingsService.findByCaseId(req.user.id, caseId);
  }

  @Get(':id')
  findOne(@Req() req: any, @Param('id') id: string) {
    return this.hearingsService.findOne(req.user.id, id);
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.hearingsService.update(req.user.id, id, dto);
  }
}

