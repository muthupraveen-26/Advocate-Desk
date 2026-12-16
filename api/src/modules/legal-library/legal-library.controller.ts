import { Controller, Get, Post, Put, Delete, Patch, Body, Param, Query, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { LegalLibraryService } from './legal-library.service';
import { LegalSearchService } from './legal-search.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('legal-library')
export class LegalLibraryController {
  constructor(
    private svc: LegalLibraryService,
    private search: LegalSearchService,
  ) {}

  // ── Research routes (must be declared before :id) ─────────────────
  @Get('search')
  legalSearch(@Req() req: any, @Query() q: any) {
    return this.search.search(req.user.id, q);
  }

  @Get('courts')
  courts() {
    return this.search.courts();
  }

  @Get('sources')
  sources() {
    return this.search.sources();
  }

  @Post() create(@Req() req: any, @Body() dto: any) { return this.svc.create(req.user.id, dto); }
  @Get() findAll(@Req() req: any, @Query() q: any) { return this.svc.findAll(req.user.id, q); }
  @Get(':id') findOne(@Req() req: any, @Param('id') id: string) { return this.svc.findOne(req.user.id, id); }
  @Put(':id') update(@Req() req: any, @Param('id') id: string, @Body() dto: any) { return this.svc.update(req.user.id, id, dto); }
  @Delete(':id') @HttpCode(HttpStatus.NO_CONTENT) remove(@Req() req: any, @Param('id') id: string) { return this.svc.remove(req.user.id, id); }
  @Patch(':id/bookmark') toggleBookmark(@Req() req: any, @Param('id') id: string) { return this.svc.toggleBookmark(req.user.id, id); }
}

