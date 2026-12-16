import { Controller, Get, UseGuards, Req } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  @Get('upcoming-hearings')
  getUpcomingHearings(@Req() req: any) {
    return this.dashboardService.getUpcomingHearings(req.user.id);
  }

  @Get('today-tasks')
  getTodayTasks(@Req() req: any) {
    return this.dashboardService.getTodayTasks(req.user.id);
  }

  @Get('recent-cases')
  getRecentCases(@Req() req: any) {
    return this.dashboardService.getRecentCases(req.user.id);
  }

  @Get('overdue-tasks')
  getOverdueTasks(@Req() req: any) {
    return this.dashboardService.getOverdueTasks(req.user.id);
  }

  @Get('activity')
  getActivity(@Req() req: any) {
    return this.dashboardService.getActivity(req.user.id);
  }
}

