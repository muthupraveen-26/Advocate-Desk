import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { FinanceService } from './finance.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('finance')
export class FinanceController {
  constructor(private financeService: FinanceService) {}

  @Post('payments') createPayment(@Req() req: any, @Body() dto: any) { return this.financeService.addPayment(req.user.id, dto); }
  @Get('payments') getPayments(@Req() req: any, @Query() q: any) { return this.financeService.getPayments(req.user.id, q); }
  @Put('payments/:id') updatePayment(@Req() req: any, @Param('id') id: string, @Body() dto: any) { return this.financeService.updatePayment(req.user.id, id, dto); }
  @Delete('payments/:id') @HttpCode(HttpStatus.NO_CONTENT) deletePayment(@Req() req: any, @Param('id') id: string) { return this.financeService.deletePayment(req.user.id, id); }

  @Post('expenses') createExpense(@Req() req: any, @Body() dto: any) { return this.financeService.addExpense(req.user.id, dto); }
  @Get('expenses') getExpenses(@Req() req: any, @Query() q: any) { return this.financeService.getExpenses(req.user.id, q); }

  @Get('summary') getSummary(@Req() req: any, @Query() q: any) { return this.financeService.getSummary(req.user.id, q); }
}

