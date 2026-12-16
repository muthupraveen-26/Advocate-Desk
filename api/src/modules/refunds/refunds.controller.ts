import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { RefundsService } from './refunds.service';

@Controller('refunds')
@UseGuards(JwtAuthGuard)
export class RefundsController {
  constructor(private refunds: RefundsService) {}

  @Get('mine')
  mine(@Req() req: any) {
    return this.refunds.listMine(req.user.id);
  }

  @Post()
  create(@Req() req: any, @Body() body: any) {
    return this.refunds.create(req.user.id, req.user.userId, body);
  }
}

@Controller('admin/refunds')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminRefundsController {
  constructor(private refunds: RefundsService) {}

  @Get()
  @RequireAdminPermissions('refunds.view')
  list(@Query() query: any) {
    return this.refunds.adminList(query);
  }

  @Get('stats')
  @RequireAdminPermissions('refunds.view')
  stats() {
    return this.refunds.adminStats();
  }

  @Patch(':id/review')
  @RequireAdminPermissions('refunds.review')
  review(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.refunds.review(id, req.user.userId, body);
  }

  @Post(':id/approve')
  @RequireAdminPermissions('refunds.approve')
  approve(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.refunds.approve(id, req.user.userId, body);
  }
}
