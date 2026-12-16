import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseGuards, Req, HttpCode, HttpStatus
} from '@nestjs/common';
import { CasesService } from './cases.service';
import { CreateCaseDto } from './dto/create-case.dto';
import { UpdateCaseDto } from './dto/update-case.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';


@UseGuards(JwtAuthGuard)
@Controller('cases')
export class CasesController {
  constructor(private casesService: CasesService) {}

  @Get('stats')
  getStats(@Req() req: any) {
    return this.casesService.getStats(req.user.id);
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateCaseDto) {
    return this.casesService.create(req.user.id, dto);
  }

  @Get()
  findAll(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('courtId') courtId?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.casesService.findAll(req.user.id, { status, courtId, search, page, limit });
  }

  @Get('court-folder/:categoryId')
  findByCourtFolder(@Req() req: any, @Param('categoryId') categoryId: string) {
    return this.casesService.findByCourtFolder(req.user.id, categoryId);
  }

  @Get(':id')
  findOne(@Req() req: any, @Param('id') id: string) {
    return this.casesService.findOne(req.user.id, id);
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateCaseDto) {
    return this.casesService.update(req.user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.casesService.remove(req.user.id, id);
  }
}

