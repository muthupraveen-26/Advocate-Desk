import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { SystemHealthService } from './system-health.service';

/**
 * Admin-only production health and configuration status. Never cached and
 * never exposed publicly. Contains statuses only — no secret values.
 */
@Controller('admin/system')
@UseGuards(JwtAuthGuard, AdminGuard)
@RequireAdminPermissions('system.view')
export class SystemController {
  constructor(private health: SystemHealthService) {}

  @Get('health')
  getHealth(@Req() req: any) {
    return this.health.report(req);
  }
}