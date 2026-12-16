import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { AdminService } from './admin.service';

/**
 * Administrator-only operations for the dedicated Admin Portal.
 * Every route is protected by JwtAuthGuard + AdminGuard (admin scope, database
 * role and named permissions re-checked on each request).
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private admin: AdminService) {}

  // ─── Dashboard ────────────────────────────────────────────────────────────

  @Get('overview')
  @RequireAdminPermissions('dashboard.view')
  overview() {
    return this.admin.overview();
  }

  @Get('permissions')
  permissions(@Req() req: any) {
    return this.admin.permissionCatalogue(req.admin);
  }

  @Get('security')
  @RequireAdminPermissions('security.view')
  security() {
    return this.admin.securitySummary();
  }

  @Get('audit-logs')
  @RequireAdminPermissions('audit.view')
  auditLogs(@Query() query: any) {
    return this.admin.auditLogs(query);
  }

  @Get('security-events')
  @RequireAdminPermissions('security.view')
  securityEvents(@Query() query: any) {
    return this.admin.securityEvents(query);
  }

  // ─── Administrator accounts ───────────────────────────────────────────────

  @Get('admins')
  @RequireAdminPermissions('admins.manage')
  listAdmins(@Query() query: any) {
    return this.admin.listAdmins(query);
  }

  @Get('admins/:id/activity')
  @RequireAdminPermissions('admins.manage')
  adminActivity(@Param('id') id: string) {
    return this.admin.adminActivity(id);
  }

  @Patch('admins/:id')
  @RequireAdminPermissions('admins.manage')
  updateAdmin(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.admin.updateAdmin(req.admin, id, body);
  }

  @Post('admins/:id/revoke-sessions')
  @RequireAdminPermissions('admins.manage')
  @HttpCode(HttpStatus.OK)
  revokeAdminSessions(@Req() req: any, @Param('id') id: string) {
    return this.admin.revokeAdminSessions(req.admin, id);
  }

  // ─── Revenue & payments ───────────────────────────────────────────────────

  @Get('revenue')
  @RequireAdminPermissions('revenue.view')
  revenue(@Query() query: any) {
    return this.admin.revenue(query);
  }

  @Get('payments')
  @RequireAdminPermissions('payments.view')
  payments(@Query() query: any) {
    return this.admin.payments(query);
  }

  @Get('payments/export')
  @RequireAdminPermissions('payments.view')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportPayments(@Query() query: any, @Res() res: Response) {
    const csv = await this.admin.exportRevenueCsv(query);
    res.setHeader('Content-Disposition', 'attachment; filename="advocate-desk-revenue.csv"');
    res.send(csv);
  }

  @Post('payments/:orderId/reconcile')
  @RequireAdminPermissions('payments.manage')
  reconcile(@Param('orderId') orderId: string) {
    return this.admin.reconcile(orderId);
  }

  @Post('payments/:orderId/refund')
  @RequireAdminPermissions('refunds.approve')
  refund(@Req() req: any, @Param('orderId') orderId: string, @Body() body: any) {
    return this.admin.refund(orderId, body, req.user.userId);
  }

  // ─── Platform pricing settings ────────────────────────────────────────────

  @Get('settings')
  @RequireAdminPermissions('settings.view')
  settings() {
    return this.admin.settings();
  }

  @Put('settings')
  @RequireAdminPermissions('settings.manage')
  updateSettings(@Req() req: any, @Body() body: any) {
    return this.admin.updateSettings(req.user.userId, body);
  }

  // ─── Advocates ────────────────────────────────────────────────────────────

  @Get('advocates')
  @RequireAdminPermissions('advocates.view')
  advocates(@Query() query: any) {
    return this.admin.advocates(query);
  }

  @Patch('advocates/:userId')
  @RequireAdminPermissions('advocates.manage')
  updateAdvocate(@Req() req: any, @Param('userId') userId: string, @Body() body: any) {
    return this.admin.updateAdvocate(req.user.userId, userId, body, req);
  }

  // ─── Documents (administrative metadata only) ─────────────────────────────

  @Get('documents')
  @RequireAdminPermissions('documents.view')
  documents(@Query() query: any) {
    return this.admin.documents(query);
  }

  @Delete('documents/:id')
  @RequireAdminPermissions('documents.manage')
  deleteDocument(@Req() req: any, @Param('id') id: string) {
    return this.admin.deleteDocument(req.user.userId, id);
  }
}
