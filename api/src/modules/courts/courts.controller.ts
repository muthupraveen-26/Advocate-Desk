import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseGuards, Req, HttpCode, HttpStatus
} from '@nestjs/common';
import { CourtsService } from './courts.service';
import { CreateCourtCategoryDto, UpdateCourtCategoryDto } from './dto/create-court-category.dto';
import { CreateCourtDto, UpdateCourtDto } from './dto/create-court.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('courts')
export class CourtsController {
  constructor(private courtsService: CourtsService) {}

  // ─── CATEGORY ENDPOINTS ──────────────────────────────────────────────────

  @Get('categories')
  findAllCategories(@Req() req: any) {
    return this.courtsService.findAllCategories(req.user.id);
  }

  @Post('categories/seed-defaults')
  seedDefaults(@Req() req: any) {
    return this.courtsService.seedDefaultCategories(req.user.id);
  }

  @Get('categories/:id')
  findCategoryById(@Req() req: any, @Param('id') id: string) {
    return this.courtsService.findCategoryById(req.user.id, id);
  }

  @Post('categories')
  createCategory(@Req() req: any, @Body() dto: CreateCourtCategoryDto) {
    return this.courtsService.createCategory(req.user.id, dto);
  }

  @Put('categories/:id')
  updateCategory(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateCourtCategoryDto) {
    return this.courtsService.updateCategory(req.user.id, id, dto);
  }

  @Delete('categories/:id')
  deleteCategory(@Req() req: any, @Param('id') id: string) {
    return this.courtsService.deleteCategory(req.user.id, id);
  }

  // ─── COURT ENDPOINTS ─────────────────────────────────────────────────────

  @Get()
  findAllCourts(
    @Req() req: any,
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return this.courtsService.findAllCourts(req.user.id, categoryId, search);
  }

  @Post()
  createCourt(@Req() req: any, @Body() dto: CreateCourtDto) {
    return this.courtsService.createCourt(req.user.id, dto);
  }

  @Get(':id')
  findCourtById(@Req() req: any, @Param('id') id: string) {
    return this.courtsService.findCourtById(req.user.id, id);
  }

  @Put(':id')
  updateCourt(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateCourtDto) {
    return this.courtsService.updateCourt(req.user.id, id, dto);
  }

  @Delete(':id')
  deleteCourt(@Req() req: any, @Param('id') id: string) {
    return this.courtsService.deleteCourt(req.user.id, id);
  }
}

