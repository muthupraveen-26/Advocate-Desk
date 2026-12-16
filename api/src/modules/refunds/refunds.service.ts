import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentPaymentsService } from '../documents/document-payments.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';

const REFUND_STATUSES = [
  'REQUESTED',
  'UNDER_REVIEW',
  'APPROVED',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'REJECTED',
] as const;

const OPEN_STATUSES = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'FAILED'];

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private prisma: PrismaService,
    private payments: DocumentPaymentsService,
    private email: EmailService,
    private notifications: NotificationsService,
    private rateLimit: RateLimitService,
  ) {}

  // ─── Advocate-facing ──────────────────────────────────────────────────────

  async listMine(advocateId: string) {
    const rows = await this.prisma.refundRequest.findMany({
      where: { advocateId },
      orderBy: { createdAt: 'desc' },
      include: {
        payment: {
          select: {
            id: true,
            orderId: true,
            paymentId: true,
            amount: true,
            currency: true,
            status: true,
            refundedTotal: true,
            templateName: true,
            templateNameTA: true,
            templateType: true,
            paidAt: true,
            createdAt: true,
            document: { select: { id: true, name: true, originalTemplateId: true } },
          },
        },
      },
    });
    return rows.map((row) => this.serialize(row));
  }

  async create(advocateId: string, userId: string, body: any) {
    const limit = await this.rateLimit.consume(`refund:create:${advocateId}`, 5, 60 * 60);
    if (!limit.allowed) {
      throw new BadRequestException('Too many refund requests. Please try again later.');
    }

    const paymentRecordId = String(body?.paymentRecordId || body?.purchaseId || '').trim();
    if (!paymentRecordId) throw new BadRequestException('A purchase reference is required');

    const payment = await this.prisma.documentPayment.findFirst({
      where: { id: paymentRecordId, advocateId },
      include: {
        advocate: { include: { user: { select: { email: true } } } },
        document: { select: { id: true, name: true, originalTemplateId: true } },
      },
    });
    if (!payment) throw new NotFoundException('Purchase not found');

    if (payment.status !== 'SUCCESSFUL') {
      throw new BadRequestException(
        `Only a successfully paid purchase can be refunded. This payment is ${payment.status}.`,
      );
    }
    const remaining = Math.max(0, Number(payment.amount) - Number(payment.refundedTotal || 0));
    if (remaining <= 0) {
      throw new BadRequestException('This payment has already been fully refunded');
    }

    const existing = await this.prisma.refundRequest.findUnique({
      where: { paymentRecordId },
    });
    if (existing) {
      throw new ConflictException(
        `A refund request already exists for this purchase (status: ${existing.status}).`,
      );
    }

    const requestedAmount =
      body?.amount !== undefined ? Math.round(Number(body.amount)) : remaining;
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
      throw new BadRequestException('Refund amount must be greater than zero');
    }
    if (requestedAmount > remaining) {
      throw new BadRequestException(
        `Refund amount cannot exceed the refundable balance of ${this.money(remaining)}`,
      );
    }

    const reason = String(body?.reason || '').trim();
    if (reason.length < 3) throw new BadRequestException('Please provide a reason for the refund');
    if (reason.length > 1000) throw new BadRequestException('Refund reason is too long');
    const explanation = body?.explanation ? String(body.explanation).trim().slice(0, 3000) : null;

    let request: any;
    try {
      request = await this.prisma.refundRequest.create({
        data: {
          paymentRecordId,
          advocateId,
          requestedAmount,
          reason,
          explanation,
          status: 'REQUESTED',
        },
        include: {
          payment: {
            include: {
              advocate: { include: { user: { select: { email: true } } } },
              document: { select: { id: true, name: true } },
            },
          },
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException('A refund request already exists for this purchase');
      }
      throw error;
    }

    await this.payments.auditPaymentEvent({
      action: 'REFUND_REQUESTED',
      entityType: 'RefundRequest',
      entityId: request.id,
      orderId: payment.orderId,
      paymentId: payment.paymentId,
      actorUserId: userId,
      actorRole: 'ADVOCATE',
      actorAdvocateId: advocateId,
      metadata: { requestedAmount, reason },
    });

    await this.notifyAdmins(request, payment);
    await this.notifyAdvocate(
      advocateId,
      'REFUND_REQUESTED',
      'Refund request received',
      `Your refund request for ${this.paymentLabel(payment)} is under review.`,
      request.id,
    );

    return this.serialize(request);
  }

  // ─── Admin-facing ─────────────────────────────────────────────────────────

  async adminList(params: any = {}) {
    const where: any = {};
    if (params.status) where.status = String(params.status).toUpperCase();
    if (params.from || params.to) {
      where.createdAt = {
        ...(params.from ? { gte: new Date(params.from) } : {}),
        ...(params.to ? { lte: new Date(params.to) } : {}),
      };
    }
    if (params.templateType) {
      where.payment = { templateType: String(params.templateType).toUpperCase() };
    }
    if (params.search) {
      const search = String(params.search);
      where.OR = [
        { reason: { contains: search } },
        { payment: { orderId: { contains: search } } },
        { payment: { paymentId: { contains: search } } },
        { advocate: { name: { contains: search } } },
        { advocate: { advocateCode: { contains: search } } },
        { advocate: { user: { email: { contains: search } } } },
      ];
    }

    const rows = await this.prisma.refundRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(params.limit) || 500, 2000),
      include: {
        advocate: {
          select: {
            id: true,
            name: true,
            advocateCode: true,
            user: { select: { email: true } },
          },
        },
        payment: {
          include: {
            document: { select: { id: true, name: true, originalTemplateId: true } },
          },
        },
      },
    });
    return rows.map((row) => this.serialize(row));
  }

  async adminStats() {
    const [requested, underReview, processing, processed, rejected, failed] = await Promise.all([
      this.prisma.refundRequest.count({ where: { status: 'REQUESTED' } }),
      this.prisma.refundRequest.count({ where: { status: 'UNDER_REVIEW' } }),
      this.prisma.refundRequest.count({ where: { status: { in: ['APPROVED', 'PROCESSING'] } } }),
      this.prisma.refundRequest.count({ where: { status: 'PROCESSED' } }),
      this.prisma.refundRequest.count({ where: { status: 'REJECTED' } }),
      this.prisma.refundRequest.count({ where: { status: 'FAILED' } }),
    ]);
    const processedAmount = await this.prisma.refundRequest.aggregate({
      where: { status: 'PROCESSED' },
      _sum: { processedAmount: true },
    });
    return {
      requested,
      underReview,
      processing,
      processed,
      rejected,
      failed,
      needsAttention: requested + underReview,
      processedAmount: Number(processedAmount._sum.processedAmount || 0),
      processedAmountLabel: this.money(Number(processedAmount._sum.processedAmount || 0)),
      statuses: REFUND_STATUSES,
    };
  }

  async review(requestId: string, userId: string, body: any) {
    const request = await this.prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: { payment: true },
    });
    if (!request) throw new NotFoundException('Refund request not found');

    const action = String(body?.action || body?.status || '').toUpperCase();
    const note = body?.adminNote || body?.note ? String(body.adminNote || body.note).slice(0, 2000) : undefined;

    if (action === 'UNDER_REVIEW' || action === 'REVIEW') {
      if (!['REQUESTED', 'UNDER_REVIEW'].includes(request.status)) {
        throw new BadRequestException(`Cannot review a request with status ${request.status}`);
      }
      const updated = await this.prisma.refundRequest.update({
        where: { id: request.id },
        data: {
          status: 'UNDER_REVIEW',
          adminNote: note ?? request.adminNote,
          reviewedByUserId: userId,
          reviewedAt: new Date(),
        },
      });
      await this.payments.auditPaymentEvent({
        action: 'REFUND_UNDER_REVIEW',
        entityType: 'RefundRequest',
        entityId: request.id,
        orderId: request.payment.orderId,
        paymentId: request.payment.paymentId,
        actorUserId: userId,
        actorRole: 'ADMIN',
        metadata: { note },
      });
      await this.audit(userId, 'REFUND_UNDER_REVIEW', request.id, {
        requestedAmount: request.requestedAmount,
        orderId: request.payment.orderId,
        note: note ?? null,
      });
      return this.serialize(updated);
    }

    if (action === 'REJECT' || action === 'REJECTED') {
      if (!['REQUESTED', 'UNDER_REVIEW'].includes(request.status)) {
        throw new BadRequestException(`Cannot reject a request with status ${request.status}`);
      }
      const updated = await this.prisma.refundRequest.update({
        where: { id: request.id },
        data: {
          status: 'REJECTED',
          adminNote: note ?? request.adminNote,
          reviewedByUserId: userId,
          reviewedAt: new Date(),
          rejectedAt: new Date(),
        },
      });
      await this.payments.auditPaymentEvent({
        action: 'REFUND_REJECTED',
        entityType: 'RefundRequest',
        entityId: request.id,
        orderId: request.payment.orderId,
        paymentId: request.payment.paymentId,
        actorUserId: userId,
        actorRole: 'ADMIN',
        metadata: { note },
      });
      await this.audit(userId, 'REFUND_REJECTED', request.id, {
        requestedAmount: request.requestedAmount,
        orderId: request.payment.orderId,
        note: note ?? null,
      });
      await this.notifyAdvocate(
        request.advocateId,
        'REFUND_REJECTED',
        'Refund request declined',
        `Your refund request for ${this.paymentLabel(request.payment)} was declined.${note ? ` Note: ${note}` : ''}`,
        request.id,
      );
      await this.emailAdvocate(request.id);
      return this.serialize(updated);
    }

    throw new BadRequestException('Unsupported review action');
  }

  async approve(requestId: string, userId: string, body: any) {
    // Refund approval is a SUPER_ADMIN-only action, regardless of which
    // permissions were delegated to an ADMIN account.
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!actor || !actor.isActive || String(actor.role).toUpperCase() !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super administrator can approve refunds');
    }

    // The frontend checkbox is a convenience; this server-side assertion is the
    // real gate. A refund is never initiated without an explicit verification.
    if (!(body?.verified === true || body?.verified === 'true')) {
      throw new BadRequestException(
        'You must confirm that you have verified the payment and the refund request.',
      );
    }

    const request = await this.prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: {
        payment: true,
        advocate: { select: { id: true, name: true, advocateCode: true } },
      },
    });
    if (!request) throw new NotFoundException('Refund request not found');

    if (request.status === 'PROCESSED') return this.serialize(request);
    if (request.status === 'REJECTED') {
      throw new BadRequestException('This refund request was rejected');
    }
    if (request.status === 'PROCESSING' && request.razorpayRefundId) {
      return this.serialize(request);
    }
    if (request.status === 'FAILED' && request.razorpayRefundId) {
      throw new BadRequestException(
        'A previous refund attempt failed at Razorpay. Review the gateway record before retrying.',
      );
    }

    const payment = request.payment;
    if (payment.status !== 'SUCCESSFUL') {
      throw new BadRequestException(`The payment is ${payment.status} and cannot be refunded`);
    }
    if (!payment.paymentId) throw new BadRequestException('The payment has no Razorpay payment ID');

    const remaining = Math.max(0, Number(payment.amount) - Number(payment.refundedTotal || 0));
    if (request.requestedAmount > remaining) {
      throw new BadRequestException(
        `The requested amount exceeds the refundable balance of ${this.money(remaining)}`,
      );
    }

    // Claim the request atomically so two admins cannot issue duplicate refunds.
    const claimed = await this.prisma.refundRequest.updateMany({
      where: {
        id: request.id,
        status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] },
      },
      data: {
        status: 'PROCESSING',
        adminNote:
          body?.adminNote || body?.note ? String(body.adminNote || body.note).slice(0, 2000) : request.adminNote,
        reviewedByUserId: userId,
        reviewedAt: request.reviewedAt || new Date(),
        approvedByUserId: userId,
        approvedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      const latest = await this.prisma.refundRequest.findUnique({ where: { id: request.id } });
      return this.serialize(latest);
    }

    await this.payments.auditPaymentEvent({
      action: 'REFUND_APPROVED',
      entityType: 'RefundRequest',
      entityId: request.id,
      orderId: payment.orderId,
      paymentId: payment.paymentId,
      actorUserId: userId,
      actorRole: 'ADMIN',
      metadata: { amount: request.requestedAmount },
    });
    await this.audit(userId, 'REFUND_APPROVED', request.id, {
      requestedAmount: request.requestedAmount,
      orderId: payment.orderId,
      paymentId: payment.paymentId,
    });

    let refund: any;
    try {
      refund = await this.payments.initiateGatewayRefund(
        payment,
        request.requestedAmount,
        `Refund approved for request ${request.id}`,
      );
    } catch (error: any) {
      const statusCode = Number(error?.statusCode || error?.error?.statusCode || 0);
      const definiteFailure = statusCode >= 400 && statusCode < 500;
      await this.prisma.refundRequest.update({
        where: { id: request.id },
        data: {
          status: definiteFailure ? 'FAILED' : 'APPROVED',
          failureReason: String(error?.message || error).slice(0, 1000),
        },
      });
      await this.payments.auditPaymentEvent({
        action: definiteFailure ? 'REFUND_FAILED' : 'REFUND_PROCESSING',
        entityType: 'RefundRequest',
        entityId: request.id,
        orderId: payment.orderId,
        paymentId: payment.paymentId,
        actorUserId: userId,
        actorRole: 'ADMIN',
        metadata: { error: String(error?.message || error).slice(0, 500) },
      });
      await this.audit(
        userId,
        definiteFailure ? 'REFUND_FAILED' : 'REFUND_PROCESSING',
        request.id,
        {
          requestedAmount: request.requestedAmount,
          orderId: payment.orderId,
          paymentId: payment.paymentId,
          error: String(error?.message || error).slice(0, 500),
        },
        definiteFailure ? 'FAILED' : 'SUCCESS',
      );
      throw new ServiceUnavailableException(
        definiteFailure
          ? `Razorpay rejected the refund: ${error?.message || 'unknown error'}`
          : 'Razorpay is temporarily unavailable. The refund remains approved and has not been marked processed.',
      );
    }

    const gatewayStatus = String(refund?.status || '').toLowerCase();
    const processed = gatewayStatus === 'processed';
    const updated = await this.prisma.refundRequest.update({
      where: { id: request.id },
      data: {
        status: processed ? 'PROCESSED' : 'PROCESSING',
        razorpayRefundId: refund?.id || null,
        refundGatewayStatus: gatewayStatus || 'unknown',
        processedAmount: processed ? request.requestedAmount : 0,
        processedAt: processed ? new Date() : null,
        failureReason: null,
      },
    });

    // Apply the verified gateway result to the payment and document
    // entitlement. Money is only counted once Razorpay reports `processed`.
    if (processed) {
      await this.payments.applyVerifiedRefund(payment, refund);
      await this.payments.auditPaymentEvent({
        action: 'REFUND_PROCESSED',
        entityType: 'RefundRequest',
        entityId: request.id,
        orderId: payment.orderId,
        paymentId: payment.paymentId,
        refundId: refund?.id,
        actorUserId: userId,
        actorRole: 'ADMIN',
        metadata: { amount: request.requestedAmount, gatewayStatus },
      });
    } else {
      await this.payments.auditPaymentEvent({
        action: 'REFUND_PROCESSING',
        entityType: 'RefundRequest',
        entityId: request.id,
        orderId: payment.orderId,
        paymentId: payment.paymentId,
        refundId: refund?.id,
        actorUserId: userId,
        actorRole: 'ADMIN',
        metadata: { amount: request.requestedAmount, gatewayStatus },
      });
    }
    await this.audit(userId, processed ? 'REFUND_PROCESSED' : 'REFUND_PROCESSING', request.id, {
      requestedAmount: request.requestedAmount,
      processedAmount: processed ? request.requestedAmount : 0,
      orderId: payment.orderId,
      paymentId: payment.paymentId,
      refundId: refund?.id || null,
      gatewayStatus,
    });

    await this.notifyAdvocate(
      request.advocateId,
      processed ? 'REFUND_PROCESSED' : 'REFUND_PROCESSING',
      processed ? 'Refund processed' : 'Refund approved',
      processed
        ? `Your refund of ${this.money(request.requestedAmount)} for ${this.paymentLabel(payment)} has been processed by Razorpay.`
        : `Your refund of ${this.money(request.requestedAmount)} for ${this.paymentLabel(payment)} has been approved and is being processed by Razorpay.`,
      request.id,
    );
    await this.emailAdvocate(request.id);

    return this.serialize(updated);
  }

  // ─── Audit ────────────────────────────────────────────────────────────────

  /**
   * Record a refund decision in the administrator-visible AuditLog.
   *
   * PaymentAuditLog remains the financial/gateway trail; AuditLog is what the
   * admin audit screen reads. Only non-sensitive identifiers and money amounts
   * are written here — never document titles, case facts or client names.
   */
  private async audit(
    userId: string,
    action: string,
    refundRequestId: string,
    values: any,
    result = 'SUCCESS',
  ) {
    try {
      const actor = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          actorRole: actor?.role || 'UNKNOWN',
          action,
          result,
          entity: 'RefundRequest',
          entityId: refundRequestId,
          newValues: JSON.stringify(values || {}).slice(0, 4000),
        },
      });
    } catch {
      // Audit logging must never break the refund flow.
    }
  }

  // ─── Notifications ────────────────────────────────────────────────────────

  private async notifyAdmins(request: any, payment: any) {
    const admins = await this.prisma.user.findMany({
      where: { deletedAt: null, isActive: true, role: { in: ['ADMIN', 'SUPER_ADMIN'] } },
      select: { id: true, email: true },
    });
    await Promise.all(
      admins.map((admin) =>
        this.notifications
          .create(admin.id, {
            type: 'REFUND_REQUEST',
            title: 'New refund request',
            message: `${payment.advocate?.name || 'An advocate'} requested a refund of ${this.money(
              request.requestedAmount,
            )} for ${this.paymentLabel(payment)}.`,
            data: JSON.stringify({ refundRequestId: request.id, orderId: payment.orderId }),
          })
          .catch(() => undefined),
      ),
    );

    const settings = await this.payments.settings().catch(() => null);
    const configured =
      String(settings?.adminNotificationEmail || '').trim() ||
      String(process.env.ADMIN_EMAILS || '')
        .split(',')
        .map((email) => email.trim())
        .filter(Boolean)
        .join(', ');
    if (!configured) {
      await this.prisma.refundRequest.update({
        where: { id: request.id },
        data: {
          adminEmailSent: false,
          adminEmailError: 'No administrator notification email is configured',
        },
      });
      return;
    }

    const result = await this.email.sendRefundRequestNotice(configured, {
      advocateName: payment.advocate?.name || 'Advocate',
      advocateCode: payment.advocate?.advocateCode || null,
      templateName: this.paymentLabel(payment),
      amountLabel: this.money(request.requestedAmount),
      reason: request.reason,
      paymentId: payment.paymentId,
      orderId: payment.orderId,
      requestId: request.id,
    });
    await this.prisma.refundRequest.update({
      where: { id: request.id },
      data: {
        adminEmailSent: result.sent,
        adminEmailError: result.sent ? null : result.reason || 'Email delivery failed',
      },
    });
  }

  private async notifyAdvocate(
    advocateId: string,
    type: string,
    title: string,
    message: string,
    refundRequestId: string,
  ) {
    const profile = await this.prisma.advocateProfile.findUnique({
      where: { id: advocateId },
      select: { userId: true },
    });
    if (!profile?.userId) return;
    await this.notifications
      .create(profile.userId, {
        type,
        title,
        message,
        data: JSON.stringify({ refundRequestId }),
      })
      .catch(() => undefined);
  }

  private async emailAdvocate(requestId: string) {
    const request = await this.prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: {
        advocate: { include: { user: { select: { email: true } } } },
        payment: true,
      },
    });
    if (!request) return;
    const to = request.advocate?.user?.email;
    if (!to) return;
    const result = await this.email.sendRefundStatusNotice(to, {
      name: request.advocate?.name,
      templateName: this.paymentLabel(request.payment),
      amountLabel: this.money(request.processedAmount || request.requestedAmount),
      status: request.status,
      note: request.adminNote,
      requestId: request.id,
    });
    await this.prisma.refundRequest.update({
      where: { id: request.id },
      data: {
        advocateEmailSent: result.sent,
        advocateEmailError: result.sent ? null : result.reason || 'Email delivery failed',
      },
    });
  }

  // ─── Serialization ────────────────────────────────────────────────────────

  private paymentLabel(payment: any) {
    return (
      payment?.templateName ||
      payment?.document?.name ||
      payment?.notes ||
      'your purchase'
    );
  }

  private money(paise: number) {
    return `₹${((Number(paise) || 0) / 100).toFixed(2)}`;
  }

  private serialize(row: any) {
    if (!row) return row;
    const payment = row.payment;
    return {
      id: row.id,
      paymentRecordId: row.paymentRecordId,
      advocateId: row.advocateId,
      advocateName: row.advocate?.name || payment?.advocate?.name || null,
      advocateCode: row.advocate?.advocateCode || payment?.advocate?.advocateCode || null,
      advocateEmail: row.advocate?.user?.email || payment?.advocate?.user?.email || null,
      templateName: this.paymentLabel(payment),
      templateNameTA: payment?.templateNameTA || null,
      templateType: payment?.templateType || null,
      originalPaymentAmount: payment?.amount || 0,
      originalPaymentAmountLabel: this.money(payment?.amount || 0),
      requestedAmount: row.requestedAmount,
      requestedAmountLabel: this.money(row.requestedAmount),
      processedAmount: row.processedAmount,
      processedAmountLabel: this.money(row.processedAmount),
      reason: row.reason,
      explanation: row.explanation,
      status: row.status,
      adminNote: row.adminNote,
      paymentStatus: payment?.status || null,
      orderId: payment?.orderId || null,
      paymentId: payment?.paymentId || null,
      razorpayRefundId: row.razorpayRefundId,
      refundGatewayStatus: row.refundGatewayStatus,
      reviewedAt: row.reviewedAt,
      approvedAt: row.approvedAt,
      rejectedAt: row.rejectedAt,
      processedAt: row.processedAt,
      failureReason: row.failureReason,
      adminEmailSent: row.adminEmailSent,
      adminEmailError: row.adminEmailError,
      advocateEmailSent: row.advocateEmailSent,
      advocateEmailError: row.advocateEmailError,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      documentId: payment?.document?.id || payment?.documentId || null,
      documentName: payment?.document?.name || null,
    };
  }
}
