import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { DocumentPaymentsService } from './document-payments.service';

@Controller('document-payments')
export class DocumentPaymentsController {
  constructor(private payments: DocumentPaymentsService) {}

  @Get('config')
  @UseGuards(JwtAuthGuard)
  config() {
    return this.payments.configStatus();
  }

  @Post('order')
  @UseGuards(JwtAuthGuard)
  createOrder(@Req() req: any, @Body() body: any) {
    return this.payments.createOrder(req.user.id, req.user.userId, body.documentId);
  }

  @Post('verify')
  @UseGuards(JwtAuthGuard)
  verify(@Req() req: any, @Body() body: any) {
    return this.payments.verify(req.user.id, req.user.userId, body);
  }

  @Get('history')
  @UseGuards(JwtAuthGuard)
  history(@Req() req: any, @Query() query: any) {
    return this.payments.history(req.user.id, query);
  }

  @Get('document/:documentId')
  @UseGuards(JwtAuthGuard)
  documentStatus(@Req() req: any, @Param('documentId') documentId: string) {
    return this.payments.documentStatus(req.user.id, documentId);
  }

  /**
   * Razorpay webhook. Public route, but every request must carry a valid
   * x-razorpay-signature computed from the exact raw body using
   * RAZORPAY_WEBHOOK_SECRET. Deliveries are de-duplicated by event ID.
   */
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  webhook(@Req() req: RawBodyRequest<Request>) {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const eventId = req.headers['x-razorpay-event-id'] as string | undefined;
    return this.payments.handleWebhook(req.rawBody, signature, eventId);
  }
}

@Controller('admin/document-payments')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminDocumentPaymentsController {
  constructor(private payments: DocumentPaymentsService) {}

  @Get()
  @RequireAdminPermissions('payments.view')
  list() {
    return this.payments.adminHistory();
  }

  @Get('config')
  @RequireAdminPermissions('payments.view')
  config() {
    return this.payments.configStatus();
  }

  @Get('settings')
  @RequireAdminPermissions('settings.view')
  settings() {
    return this.payments.adminSettings();
  }

  @Put('settings')
  @RequireAdminPermissions('settings.manage')
  updateSettings(@Req() req: any, @Body() body: any) {
    return this.payments.adminUpdateSettings(req.user.userId, body);
  }

  /** Reconcile an uncertain/pending order with Razorpay. */
  @Post('reconcile/:orderId')
  @RequireAdminPermissions('payments.manage')
  reconcile(@Param('orderId') orderId: string) {
    return this.payments.reconcileOrder(orderId);
  }
}
