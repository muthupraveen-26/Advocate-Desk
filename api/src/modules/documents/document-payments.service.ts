import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailService } from '../email/email.service';
import { RateLimitService } from '../rate-limit/rate-limit.service';

/**
 * Payment lifecycle states stored in DocumentPayment.status:
 *   CREATED → PENDING/PROCESSING → SUCCESSFUL | FAILED | CANCELLED | REFUNDED
 *
 * A document is only unlocked after the backend has verified the Razorpay
 * signature AND confirmed the payment (amount, currency, order) with the
 * Razorpay API or a signature-verified webhook. The frontend can never set a
 * payment to SUCCESSFUL on its own.
 */
const DEFAULT_TEMPLATE_PRICE_PAISE = 1000;
const CURRENCY = 'INR';
const REVISION_LIMIT = 2;
const REVISION_WINDOW_HOURS = 12;
const OPEN_ORDER_REUSE_MS = 30 * 60 * 1000;

const STATUS = {
  CREATED: 'CREATED',
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SUCCESSFUL: 'SUCCESSFUL',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
} as const;

const REFUND_STATUS = {
  REQUESTED: 'REQUESTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  PROCESSING: 'PROCESSING',
  PROCESSED: 'PROCESSED',
  FAILED: 'FAILED',
  REJECTED: 'REJECTED',
} as const;

const TEMPLATE_TYPE = {
  ADMIN: 'ADMIN',
  CUSTOM: 'CUSTOM',
} as const;

const Razorpay = require('razorpay');

@Injectable()
export class DocumentPaymentsService {
  private readonly logger = new Logger(DocumentPaymentsService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private email: EmailService,
    private rateLimit: RateLimitService,
  ) {}

  // ─── Platform settings & per-template pricing ─────────────────────────────

  /** Singleton PlatformSettings row (created on first use, admin-editable). */
  async settings() {
    let row = await this.prisma.platformSettings.findUnique({ where: { id: 'default' } });
    if (!row) {
      try {
        row = await this.prisma.platformSettings.create({ data: { id: 'default' } });
      } catch {
        row = await this.prisma.platformSettings.findUnique({ where: { id: 'default' } });
      }
    }
    return row;
  }

  /** ₹ label for a paise amount: 1000 → "₹10.00". */
  amountLabel(amount: number) {
    return `₹${((Number(amount) || 0) / 100).toFixed(2)}`;
  }

  effectiveDefaultPrice(settings: any) {
    return Number(settings?.defaultTemplatePrice) > 0
      ? Number(settings.defaultTemplatePrice)
      : DEFAULT_TEMPLATE_PRICE_PAISE;
  }

  /**
   * The platform service fee (paise) charged for working copies of templates
   * uploaded by an advocate. Controlled by the administrator; the entire
   * amount is ADVOCATE DESK revenue (no advocate payout/split).
   */
  effectiveAdvocateTemplateFee(settings: any) {
    return Number(settings?.advocateTemplateFee) > 0
      ? Number(settings.advocateTemplateFee)
      : DEFAULT_TEMPLATE_PRICE_PAISE;
  }

  /**
   * Resolve the payable amount and immutable template metadata for a working
   * copy. The source of truth is always the server-side PlatformSettings and
   * the template ownership relationship:
   *   • Admin/global template  → explicit template price, else admin template price
   *   • Advocate-owned template → admin-configured custom-template service fee
   */
  async priceDetailsForDocument(documentId: string): Promise<{
    amount: number;
    currency: string;
    templateId: string | null;
    templateName: string | null;
    templateNameTA: string | null;
    templateType: 'ADMIN' | 'CUSTOM';
    priceSource: 'ADMIN_TEMPLATE' | 'CUSTOM_TEMPLATE' | 'TEMPLATE_OVERRIDE';
  }> {
    const settings = await this.settings();
    const fallback = this.effectiveDefaultPrice(settings);
    const document = documentId
      ? await this.prisma.document.findUnique({
          where: { id: documentId },
          select: { id: true, name: true, originalTemplateId: true, templateId: true },
        })
      : null;
    let amount = fallback;
    let template: any = null;
    const sourceTemplateId = document?.originalTemplateId || document?.templateId || null;
    if (sourceTemplateId) {
      template = await this.prisma.documentTemplate.findUnique({
        where: { id: sourceTemplateId },
        select: { id: true, name: true, nameTA: true, advocateId: true, pricingType: true, price: true },
      });
    }

    let templateType: 'ADMIN' | 'CUSTOM' = TEMPLATE_TYPE.ADMIN;
    let priceSource: 'ADMIN_TEMPLATE' | 'CUSTOM_TEMPLATE' | 'TEMPLATE_OVERRIDE' = 'ADMIN_TEMPLATE';

    if (template?.advocateId) {
      templateType = TEMPLATE_TYPE.CUSTOM;
      priceSource = 'CUSTOM_TEMPLATE';
      amount = this.effectiveAdvocateTemplateFee(settings);
    } else if (template?.pricingType === 'PAID' && Number(template.price) > 0) {
      priceSource = 'TEMPLATE_OVERRIDE';
      amount = Number(template.price);
    }

    return {
      amount: Math.max(0, Math.round(amount)),
      currency: CURRENCY,
      templateId: template?.id || sourceTemplateId || null,
      templateName: template?.name || document?.name || null,
      templateNameTA: template?.nameTA || null,
      templateType,
      priceSource,
    };
  }

  async priceForDocument(documentId: string): Promise<number> {
    return (await this.priceDetailsForDocument(documentId)).amount;
  }

  // ─── Configuration ────────────────────────────────────────────────────────

  private get mode(): 'test' | 'live' {
    return (process.env.RAZORPAY_MODE || 'test').trim().toLowerCase() === 'live' ? 'live' : 'test';
  }

  private get keyId() {
    return (process.env.RAZORPAY_KEY_ID || '').trim();
  }

  private get keySecret() {
    return (process.env.RAZORPAY_KEY_SECRET || '').trim();
  }

  private get webhookSecret() {
    return (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  }

  private get modeMismatch(): string | null {
    if (!this.keyId) return null;
    const isLiveKey = this.keyId.startsWith('rzp_live_');
    if (this.mode === 'live' && !isLiveKey) {
      return 'RAZORPAY_MODE=live but the configured RAZORPAY_KEY_ID is not a live key (must start with rzp_live_).';
    }
    if (this.mode === 'test' && isLiveKey) {
      return 'RAZORPAY_MODE=test but the configured RAZORPAY_KEY_ID is a live key (rzp_live_). Use test keys (rzp_test_) unless you deliberately enable live mode.';
    }
    return null;
  }

  async configStatus() {
    const settings = await this.settings();
    const defaultAmount = this.effectiveDefaultPrice(settings);
    const defaultLabel = this.amountLabel(defaultAmount);
    const fee = this.effectiveAdvocateTemplateFee(settings);
    const base: any = {
      webhookConfigured: Boolean(this.webhookSecret),
      amount: defaultAmount,
      amountLabel: defaultLabel,
      currency: CURRENCY,
      defaultTemplatePrice: defaultAmount,
      defaultTemplatePriceLabel: defaultLabel,
      advocateTemplateFee: fee,
      advocateTemplateFeeLabel: this.amountLabel(fee),
      adminTemplatePrice: defaultAmount,
      adminTemplatePriceLabel: defaultLabel,
      customTemplateServiceFee: fee,
      customTemplateServiceFeeLabel: this.amountLabel(fee),
      adminNotificationEmail: settings.adminNotificationEmail || null,
      adminNotificationEmailConfigured: Boolean(
        settings.adminNotificationEmail || String(process.env.ADMIN_EMAILS || '').trim(),
      ),
      moderationEnabled: Boolean(settings.moderationEnabled),
      purchaseAccessDays: Number(settings.purchaseAccessDays) || 0,
      revisionLimit: REVISION_LIMIT,
      revisionWindowHours: REVISION_WINDOW_HOURS,
      statuses: Object.values(STATUS),
      refundStatuses: Object.values(REFUND_STATUS),
    };
    const mismatch = this.modeMismatch;
    return {
      ...base,
      configured: Boolean(this.keyId && this.keySecret && !mismatch),
      credentialsPresent: Boolean(this.keyId && this.keySecret),
      keyId: this.keyId || null,
      mode: this.keyId ? this.mode : 'unconfigured',
      warning: mismatch,
      message:
        !this.keyId || !this.keySecret
          ? 'Razorpay keys are not configured. Set RAZORPAY_MODE=test plus RAZORPAY_KEY_ID (rzp_test_…) and RAZORPAY_KEY_SECRET in the API environment.'
          : mismatch
            ? mismatch
            : `Razorpay ${this.mode === 'live' ? 'LIVE' : 'TEST'} mode is active. Revenue is collected into the Advocate Desk merchant account.`,
    };
  }

  /**
   * Performs a real Razorpay API call to confirm the configured credentials
   * work. Used by the admin health check; never returns the key secret.
   */
  async verifyCredentials(): Promise<{
    configured: boolean;
    mode: 'test' | 'live' | 'unconfigured';
    connected: boolean;
    error: string | null;
    checkedAt: string;
  }> {
    const checkedAt = new Date().toISOString();
    if (!this.keyId || !this.keySecret || this.modeMismatch) {
      return {
        configured: false,
        mode: this.keyId ? this.mode : 'unconfigured',
        connected: false,
        error: this.modeMismatch || 'Razorpay credentials are not configured',
        checkedAt,
      };
    }
    try {
      await this.client().orders.all({ count: 1 });
      return { configured: true, mode: this.mode, connected: true, error: null, checkedAt };
    } catch (error: any) {
      return {
        configured: true,
        mode: this.mode,
        connected: false,
        error: String(error?.error?.description || error?.message || error).slice(0, 300),
        checkedAt,
      };
    }
  }

  private client() {
    if (!this.keyId || !this.keySecret) {
      throw new ServiceUnavailableException(
        'Razorpay is not configured on this server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the API environment.',
      );
    }
    const mismatch = this.modeMismatch;
    if (mismatch) throw new ServiceUnavailableException(mismatch);
    return new Razorpay({ key_id: this.keyId, key_secret: this.keySecret });
  }

  private async getOwnedDocument(advocateId: string, documentId: string) {
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, advocateId, deletedAt: null },
    });
    if (!document) throw new NotFoundException('Document not found');
    return document;
  }

  private entitlementActive(document: any) {
    const limit = Number(document.revisionLimit) || 0;
    const used = Number(document.revisionsUsed) || 0;
    const expiresAt = document.revisionExpiresAt ? new Date(document.revisionExpiresAt) : null;
    const expired = Boolean(expiresAt && expiresAt.getTime() <= Date.now());
    return document.paymentStatus === 'PAID' && !expired && used < limit;
  }

  // ─── Order creation ───────────────────────────────────────────────────────

  async createOrder(advocateId: string, userId: string, documentId: string) {
    if (!documentId) throw new BadRequestException('documentId is required');
    const document = await this.getOwnedDocument(advocateId, documentId);

    if (!document.isGenerated) {
      throw new BadRequestException(
        'Only documents generated from a template require a download payment.',
      );
    }

    if (document.paymentStatus === 'PAID' && this.entitlementActive(document)) {
      return this.alreadyPaidResponse(document);
    }

    const details = await this.priceDetailsForDocument(documentId);
    const amount = details.amount;
    if (amount <= 0) {
      throw new BadRequestException('The platform price is not configured. Please contact the administrator.');
    }
    const amountLabel = this.amountLabel(amount);

    // Reuse a still-open order instead of creating a duplicate purchase.
    const existingOpen = await this.prisma.documentPayment.findFirst({
      where: {
        documentId,
        advocateId,
        amount,
        status: { in: [STATUS.CREATED, STATUS.PENDING, STATUS.PROCESSING] },
        createdAt: { gte: new Date(Date.now() - OPEN_ORDER_REUSE_MS) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existingOpen) {
      const result: any = {
        alreadyPaid: false,
        reused: true,
        orderId: existingOpen.orderId,
        paymentRecordId: existingOpen.id,
        amount,
        amountLabel,
        currency: CURRENCY,
        keyId: this.keyId,
        mode: existingOpen.mode,
        documentId,
        documentName: document.name,
        templateName: details.templateName,
        templateType: details.templateType,
        description: `Download ${document.name}`,
        prefill: {},
      };
      return result;
    }

    const razorpay = this.client();
    const receipt = `doc_${documentId.replace(/-/g, '').slice(0, 12)}_${Date.now()}`.slice(0, 40);

    let order: any;
    try {
      order = await razorpay.orders.create({
        amount,
        currency: CURRENCY,
        receipt,
        notes: { documentId, advocateId, documentName: document.name, purpose: 'Advocate Desk document download' },
      });
    } catch (error: any) {
      this.logger.error(`Razorpay order creation failed: ${error?.message || error}`);
      throw new ServiceUnavailableException(
        `Could not create the payment order: ${
          error?.error?.description || error?.message || 'Razorpay request failed'
        }`,
      );
    }

    const payment = await this.prisma.documentPayment.create({
      data: {
        advocateId,
        documentId,
        orderId: order.id,
        amount,
        currency: CURRENCY,
        status: STATUS.CREATED,
        receipt,
        notes: document.name,
        templateId: details.templateId,
        templateName: details.templateName,
        templateNameTA: details.templateNameTA,
        templateType: details.templateType,
        priceSource: details.priceSource,
        mode: this.mode,
      },
    });

    await this.audit(userId, 'DOCUMENT_PAYMENT_ORDER_CREATED', 'DocumentPayment', payment.id, {
      documentId,
      orderId: order.id,
      amount,
      templateId: details.templateId,
      templateType: details.templateType,
      priceSource: details.priceSource,
      mode: this.mode,
    });

    return {
      alreadyPaid: false,
      orderId: order.id,
      paymentRecordId: payment.id,
      amount,
      amountLabel,
      currency: CURRENCY,
      keyId: this.keyId,
      documentId,
      documentName: document.name,
      description: `Download ${document.name}`,
      prefill: {},
    };
  }

  // ─── Verification ─────────────────────────────────────────────────────────

  async verify(
    advocateId: string,
    userId: string,
    dto: {
      orderId?: string;
      razorpayOrderId?: string;
      paymentId?: string;
      razorpayPaymentId?: string;
      signature?: string;
      razorpaySignature?: string;
      documentId?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    },
  ) {
    const orderId = dto.orderId || dto.razorpayOrderId || dto.razorpay_order_id;
    const paymentId = dto.paymentId || dto.razorpayPaymentId || dto.razorpay_payment_id;
    const signature = dto.signature || dto.razorpaySignature || dto.razorpay_signature;

    if (!orderId || !paymentId || !signature) {
      throw new BadRequestException('orderId, paymentId and signature are required to verify a payment');
    }

    if (!this.keySecret) {
      throw new ServiceUnavailableException('Razorpay is not configured on this server, so payments cannot be verified.');
    }

    const payment = await this.prisma.documentPayment.findFirst({
      where: { orderId, advocateId },
      include: { document: true },
    });
    if (!payment) throw new NotFoundException('Payment order not found');

    if (payment.status === STATUS.SUCCESSFUL) {
      return this.successResponse(payment, {
        alreadyVerified: true,
        documentId: payment.documentId,
        orderId,
        paymentId: payment.paymentId!,
      });
    }
    if (payment.status === STATUS.REFUNDED) {
      throw new BadRequestException('This payment has been refunded. Downloads remain locked.');
    }

    const expected = createHmac('sha256', this.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    if (!this.safeEqual(expected, signature)) {
      // Never mark a payment FAILED based on a frontend-supplied signature:
      // that would let a client cancel its own order. The order stays open
      // until Razorpay tells us otherwise.
      await this.audit(userId, 'DOCUMENT_PAYMENT_SIGNATURE_INVALID', 'DocumentPayment', payment.id, {
        orderId,
        documentId: payment.documentId,
      });
      throw new BadRequestException('Payment signature verification failed');
    }

    // Signature is valid — confirm with the Razorpay API.
    let remote: any;
    try {
      remote = await this.client().payments.fetch(paymentId);
    } catch (error: any) {
      // Network problem: status is uncertain. Record PENDING and ask the user
      // to retry / reconcile instead of lying about failure.
      await this.prisma.documentPayment.update({
        where: { id: payment.id },
        data: {
          status: STATUS.PENDING,
          paymentId: payment.paymentId || paymentId,
          gatewayStatus: 'confirmation_unavailable',
          failureReason: 'Payment confirmation with Razorpay is temporarily unavailable',
        },
      });
      this.logger.warn(`Razorpay fetch failed for ${paymentId}: ${error?.message || error}`);
      throw new ServiceUnavailableException(
        'Payment status is pending confirmation from Razorpay. Please retry in a moment — your download will unlock automatically once confirmed.',
      );
    }

    this.assertRemoteMatches(payment, remote, orderId, paymentId);

    if (remote.status === 'captured') {
      const updated = await this.markSuccessful(
        payment.id,
        remote.id || paymentId,
        signature,
        remote.method,
        remote.status,
      );
      await this.audit(userId, 'DOCUMENT_PAYMENT_VERIFIED', 'DocumentPayment', payment.id, {
        orderId,
        paymentId,
        documentId: payment.documentId,
        amount: remote.amount,
      });
      return this.successResponse(updated, {
        alreadyVerified: false,
        documentId: payment.documentId,
        orderId,
        paymentId: remote.id || paymentId,
      });
    }

    if (remote.status === 'failed') {
      await this.prisma.documentPayment.update({
        where: { id: payment.id },
        data: {
          status: STATUS.FAILED,
          paymentId: remote.id || paymentId,
          gatewayStatus: remote.status,
          failureReason: remote.error_description || remote.error_reason || 'Payment failed at Razorpay',
        },
      });
      throw new BadRequestException(
        `Payment failed${remote.error_description ? `: ${remote.error_description}` : ''}. You can retry the payment.`,
      );
    }

    // authorized / created / pending → uncertain. Do not unlock, do not fail.
    await this.prisma.documentPayment.update({
      where: { id: payment.id },
      data: {
        status: remote.status === 'authorized' ? STATUS.PROCESSING : STATUS.PENDING,
        paymentId: remote.id || paymentId,
        gatewayStatus: remote.status,
        failureReason: null,
      },
    });
    throw new BadRequestException(
      `Payment is ${remote.status || 'pending'}. Downloads unlock only after Razorpay confirms a captured payment.`,
    );
  }

  /** Reject any remote payment that does not match the stored order/amount. */
  private assertRemoteMatches(payment: any, remote: any, orderId: string, paymentId: string) {
    if (!remote || !remote.id) {
      throw new BadRequestException('Razorpay did not return a valid payment');
    }
    if (remote.order_id && remote.order_id !== orderId) {
      throw new BadRequestException('Payment does not belong to this order');
    }
    if (Number(remote.amount) !== Number(payment.amount)) {
      throw new BadRequestException('Payment amount does not match the order amount');
    }
    if (remote.currency && String(remote.currency).toUpperCase() !== String(payment.currency || 'INR').toUpperCase()) {
      throw new BadRequestException('Payment currency does not match the order currency');
    }
    if (remote.id && remote.id !== paymentId) {
      throw new BadRequestException('Payment ID does not match the verified payment');
    }
  }

  private async successResponse(payment: any, extra: any) {
    const document = await this.prisma.document.findUnique({ where: { id: payment.documentId } });
    return {
      success: true,
      verified: true,
      alreadyVerified: !!extra.alreadyVerified,
      documentId: payment.documentId,
      orderId: extra.orderId || payment.orderId,
      paymentId: extra.paymentId || payment.paymentId,
      paymentStatus: STATUS.SUCCESSFUL,
      documentStatus: this.buildDocumentStatus(document),
      downloadUnlocked: document?.paymentStatus === 'PAID',
      amount: payment.amount,
      amountLabel: this.amountLabel(payment.amount),
      currency: payment.currency,
      paidAt: payment.paidAt,
      documentName: document?.name || null,
    };
  }

  private async markSuccessful(
    paymentRecordId: string,
    razorpayPaymentId?: string,
    signature?: string,
    method?: string,
    gatewayStatus?: string,
  ) {
    const payment = await this.prisma.documentPayment.findUnique({ where: { id: paymentRecordId } });
    if (!payment) throw new NotFoundException('Payment record not found');
    if (payment.status === STATUS.SUCCESSFUL) return payment;

    const paidAt = new Date();
    const revisionExpiresAt = new Date(paidAt.getTime() + REVISION_WINDOW_HOURS * 60 * 60 * 1000);

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.documentPayment.update({
        where: { id: paymentRecordId },
        data: {
          status: STATUS.SUCCESSFUL,
          paymentId: razorpayPaymentId || payment.paymentId,
          signature: signature || payment.signature,
          method: method || payment.method,
          gatewayStatus: gatewayStatus || 'captured',
          paidAt,
          failureReason: null,
        },
      });
      await tx.document.update({
        where: { id: payment.documentId },
        data: {
          paymentStatus: 'PAID',
          paidAt,
          paymentId: record.id,
          revisionLimit: REVISION_LIMIT,
          revisionsUsed: 0,
          revisionExpiresAt,
        },
      });
      return record;
    });

    return updated;
  }

  // ─── Webhooks ─────────────────────────────────────────────────────────────

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventId?: string) {
    if (!this.webhookSecret) {
      throw new ServiceUnavailableException('RAZORPAY_WEBHOOK_SECRET is not configured. Webhooks cannot be verified.');
    }
    if (!rawBody?.length) throw new BadRequestException('Empty webhook body');
    if (!signature) throw new UnauthorizedException('Missing Razorpay webhook signature');

    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const signatureOk = this.safeEqual(expected, signature);

    let payload: any = {};
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      payload = {};
    }

    const event = String(payload?.event || 'unknown');
    const eventIdValue = eventId || payload?.id || payload?.event_id || null;

    if (!signatureOk) {
      try {
        await this.prisma.paymentWebhookLog.create({
          data: {
            eventId: eventIdValue ? `invalid_${eventIdValue}` : null,
            event,
            payload: rawBody.toString('utf8').slice(0, 20000),
            signatureOk: false,
            status: 'FAILED',
            error: 'Invalid webhook signature',
          },
        });
      } catch {
        // A repeated invalid delivery can collide on the unique event id.
      }
      throw new UnauthorizedException('Invalid Razorpay webhook signature');
    }

    // Idempotency: Razorpay retries deliveries and may send duplicates. The
    // unique event id is the final authority; check first for a cheap fast
    // path, then rely on the unique constraint if two deliveries race.
    if (eventIdValue) {
      const seen = await this.prisma.paymentWebhookLog.findUnique({ where: { eventId: eventIdValue } });
      if (seen) {
        return { received: true, duplicate: true, event, eventId: eventIdValue };
      }
    }

    const entity = payload?.payload?.payment?.entity || payload?.payload?.order?.entity || null;
    const refundEntity = payload?.payload?.refund?.entity || null;
    const orderId: string | undefined =
      entity?.order_id ||
      refundEntity?.order_id ||
      (event.startsWith('order.') ? entity?.id : undefined);
    const razorpayPaymentId: string | undefined =
      payload?.payload?.payment?.entity?.id || refundEntity?.payment_id || undefined;

    // Refund webhooks usually identify the payment but not the order, so fall
    // back to matching on the Razorpay payment ID we stored during capture.
    let record = orderId
      ? await this.prisma.documentPayment.findUnique({ where: { orderId } })
      : null;
    if (!record && razorpayPaymentId) {
      record = await this.prisma.documentPayment.findFirst({ where: { paymentId: razorpayPaymentId } });
    }

    let log: any;
    try {
      log = await this.prisma.paymentWebhookLog.create({
        data: {
          paymentId: record?.id || null,
          eventId: eventIdValue,
          event,
          payload: JSON.stringify(payload).slice(0, 20000),
          signatureOk: true,
          status: 'RECEIVED',
        },
      });
    } catch (error: any) {
      // P2002 = unique constraint on eventId. Another instance processed the
      // same delivery between our lookup and insert; treat it as a duplicate.
      if (error?.code === 'P2002') {
        return { received: true, duplicate: true, event, eventId: eventIdValue };
      }
      throw error;
    }

    try {
      const result = await this.processWebhookEvent(event, record, payload, razorpayPaymentId, orderId);
      await this.prisma.paymentWebhookLog.update({
        where: { id: log.id },
        data: {
          status: record ? 'PROCESSED' : 'IGNORED',
          processedAt: new Date(),
          paymentId: record?.id || null,
        },
      });
      return { received: true, event, ...result };
    } catch (error: any) {
      await this.prisma.paymentWebhookLog.update({
        where: { id: log.id },
        data: { status: 'FAILED', error: String(error?.message || error).slice(0, 1000), processedAt: new Date() },
      });
      throw error;
    }
  }

  private async processWebhookEvent(
    event: string,
    record: any,
    payload: any,
    razorpayPaymentId: string | undefined,
    orderId: string | undefined,
  ) {
    if (!record) return { ignored: true, reason: 'Unknown payment order' };

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = payload?.payload?.payment?.entity;
      const orderEntity = payload?.payload?.order?.entity;
      const amount =
        paymentEntity?.amount ??
        (orderEntity?.amount_paid !== undefined ? orderEntity.amount_paid : orderEntity?.amount);
      const currency = paymentEntity?.currency || orderEntity?.currency;
      const orderIdFromEvent = paymentEntity?.order_id || orderEntity?.id;

      // Validate amount/currency/order when the event carries them, so a
      // tampered or mismatched capture can never unlock a document.
      if (amount !== undefined && Number(amount) !== Number(record.amount)) {
        throw new BadRequestException('Webhook payment amount does not match the order amount');
      }
      if (currency && String(currency).toUpperCase() !== String(record.currency || 'INR').toUpperCase()) {
        throw new BadRequestException('Webhook currency does not match the order currency');
      }
      if (orderIdFromEvent && orderIdFromEvent !== record.orderId) {
        throw new BadRequestException('Webhook order does not match the payment record');
      }
      const updated = await this.markSuccessful(
        record.id,
        razorpayPaymentId || record.paymentId || undefined,
        undefined,
        paymentEntity?.method,
        'captured',
      );
      await this.auditPaymentEvent({
        action: 'PAYMENT_CAPTURED_WEBHOOK',
        entityType: 'DocumentPayment',
        entityId: record.id,
        orderId: record.orderId,
        paymentId: razorpayPaymentId || record.paymentId,
        actorRole: 'GATEWAY',
        metadata: { event, amount, currency },
      });
      return { paymentStatus: updated.status, documentId: updated.documentId };
    }

    if (event === 'payment.failed') {
      if ([STATUS.SUCCESSFUL, STATUS.REFUNDED].includes(record.status as any)) {
        return { ignored: true, reason: `Payment already ${record.status}` };
      }
      await this.prisma.documentPayment.update({
        where: { id: record.id },
        data: {
          status: STATUS.FAILED,
          paymentId: razorpayPaymentId || record.paymentId,
          gatewayStatus: 'failed',
          failureReason:
            payload?.payload?.payment?.entity?.error_description || 'Payment failed at Razorpay',
        },
      });
      await this.auditPaymentEvent({
        action: 'PAYMENT_FAILED_WEBHOOK',
        entityType: 'DocumentPayment',
        entityId: record.id,
        orderId: record.orderId,
        paymentId: razorpayPaymentId || record.paymentId,
        actorRole: 'GATEWAY',
        metadata: { event },
      });
      return { paymentStatus: STATUS.FAILED };
    }

    if (event === 'payment.authorized') {
      if (record.status !== STATUS.SUCCESSFUL) {
        await this.prisma.documentPayment.update({
          where: { id: record.id },
          data: {
            status: STATUS.PROCESSING,
            paymentId: razorpayPaymentId || record.paymentId,
            gatewayStatus: 'authorized',
          },
        });
      }
      return { paymentStatus: STATUS.PROCESSING, note: 'Authorization captured only; download stays locked until capture.' };
    }

    if (
      event === 'refund.created' ||
      event === 'refund.processed' ||
      event === 'refund.failed' ||
      event === 'payment.refunded'
    ) {
      const refund = payload?.payload?.refund?.entity;
      const refundStatus = String(refund?.status || (event === 'refund.failed' ? 'failed' : 'processed')).toLowerCase();

      if (refundStatus === 'failed') {
        if (refund?.id) {
          await this.prisma.refundRequest.updateMany({
            where: { razorpayRefundId: refund.id },
            data: {
              status: 'FAILED',
              refundGatewayStatus: 'failed',
              failureReason: refund?.error_description || 'Refund failed at Razorpay',
            },
          });
        }
        await this.auditPaymentEvent({
          action: 'REFUND_FAILED',
          entityType: 'DocumentPayment',
          entityId: record.id,
          orderId: record.orderId,
          paymentId: record.paymentId,
          refundId: refund?.id,
          actorRole: 'GATEWAY',
          metadata: { event, status: refundStatus },
        });
        return { paymentStatus: record.status, refundStatus: 'FAILED' };
      }

      if (refundStatus !== 'processed') {
        // Refunds are often created in `pending` state. Never mark the payment
        // refunded until Razorpay confirms `processed`.
        if (refund?.id) {
          await this.prisma.refundRequest.updateMany({
            where: { razorpayRefundId: refund.id },
            data: {
              status: 'PROCESSING',
              refundGatewayStatus: refundStatus,
            },
          });
        }
        return { paymentStatus: record.status, refundStatus: 'PROCESSING' };
      }

      const refundAmount =
        refund?.amount !== undefined && Number(refund.amount) > 0
          ? Number(refund.amount)
          : record.amount;
      const applied = await this.applyVerifiedRefund(record, {
        id: refund?.id || record.refundId,
        amount: refundAmount,
        status: 'processed',
      });
      await this.auditPaymentEvent({
        action: 'REFUND_PROCESSED',
        entityType: 'DocumentPayment',
        entityId: record.id,
        orderId: record.orderId,
        paymentId: record.paymentId,
        refundId: refund?.id || record.refundId,
        actorRole: 'GATEWAY',
        metadata: { event, amount: refundAmount, fullyRefunded: applied.fullyRefunded },
      });
      return {
        paymentStatus: applied.payment.status,
        refundStatus: 'PROCESSED',
        fullyRefunded: applied.fullyRefunded,
        orderId,
      };
    }

    return { event };
  }

  // ─── Reconcile & refund (admin) ───────────────────────────────────────────

  /** Summary of webhook deliveries for the admin health check (no payloads). */
  async webhookStatus() {
    const [total, verified, processed, failed, last] = await Promise.all([
      this.prisma.paymentWebhookLog.count(),
      this.prisma.paymentWebhookLog.count({ where: { signatureOk: true } }),
      this.prisma.paymentWebhookLog.count({ where: { status: 'PROCESSED' } }),
      this.prisma.paymentWebhookLog.count({ where: { status: 'FAILED' } }),
      this.prisma.paymentWebhookLog.findFirst({
        where: { signatureOk: true },
        orderBy: { createdAt: 'desc' },
        select: { event: true, status: true, createdAt: true },
      }),
    ]);
    return {
      secretConfigured: Boolean(this.webhookSecret),
      endpoint: '/api/v1/document-payments/webhook',
      verified: verified > 0,
      total,
      verifiedDeliveries: verified,
      processed,
      failed,
      lastVerifiedAt: last?.createdAt || null,
      lastEvent: last?.event || null,
    };
  }

  /**
   * Delayed/ missed webhook safety net. Reconciles recent open orders directly
   * with Razorpay so a dropped delivery cannot leave a captured payment locked.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcileOpenPayments() {
    if (String(process.env.RAZORPAY_RECONCILE_ENABLED || 'true').toLowerCase() === 'false') return;
    if (!this.keyId || !this.keySecret || this.modeMismatch) return;
    const open = await this.prisma.documentPayment.findMany({
      where: {
        status: { in: [STATUS.CREATED, STATUS.PENDING, STATUS.PROCESSING] },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'asc' },
      take: 20,
      select: { orderId: true },
    });
    for (const row of open) {
      try {
        await this.reconcileOrder(row.orderId);
      } catch (error: any) {
        this.logger.warn(`Scheduled reconciliation failed for ${row.orderId}: ${error?.message || error}`);
      }
    }
  }

  /** Ask Razorpay for the real state of an order and repair our record. */
  async reconcileOrder(orderId: string) {
    if (!orderId) throw new BadRequestException('orderId is required');
    const record = await this.prisma.documentPayment.findUnique({ where: { orderId } });
    if (!record) throw new NotFoundException('Payment order not found');

    const razorpay = this.client();
    let payments: any[] = [];
    try {
      const result: any = await razorpay.orders.fetchPayments(orderId);
      payments = result?.items || result || [];
    } catch (error: any) {
      throw new ServiceUnavailableException(`Could not reconcile with Razorpay: ${error?.message || error}`);
    }

    const captured = payments.find((p) => p.status === 'captured');
    const authorized = payments.find((p) => p.status === 'authorized');
    const failed = payments.find((p) => p.status === 'failed');

    if (captured) {
      if (Number(captured.amount) !== Number(record.amount)) {
        throw new BadRequestException('Captured amount does not match the stored order amount');
      }
      const updated = await this.markSuccessful(record.id, captured.id, undefined, captured.method, 'captured');
      await this.audit(record.advocateId, 'DOCUMENT_PAYMENT_RECONCILED', 'DocumentPayment', record.id, {
        orderId,
        paymentId: captured.id,
        status: updated.status,
      });
      return { orderId, status: updated.status, paymentId: captured.id, reconciled: true };
    }
    if (authorized) {
      await this.prisma.documentPayment.update({
        where: { id: record.id },
        data: {
          status: STATUS.PROCESSING,
          paymentId: authorized.id,
          gatewayStatus: 'authorized',
        },
      });
      return { orderId, status: STATUS.PROCESSING, paymentId: authorized.id, reconciled: true };
    }
    if (failed) {
      await this.prisma.documentPayment.update({
        where: { id: record.id },
        data: {
          status: STATUS.FAILED,
          paymentId: failed.id,
          gatewayStatus: 'failed',
          failureReason: failed.error_description || 'Payment failed at Razorpay',
        },
      });
      return { orderId, status: STATUS.FAILED, paymentId: failed.id, reconciled: true };
    }
    await this.prisma.documentPayment.update({
      where: { id: record.id },
      data: { status: STATUS.PENDING, gatewayStatus: 'no_payment' },
    });
    return { orderId, status: STATUS.PENDING, reconciled: true, note: 'No completed Razorpay payment for this order yet.' };
  }

  /**
   * Creates a refund at Razorpay. This only talks to the gateway; the caller
   * must apply the returned gateway STATUS (processed / pending / failed)
   * before changing local entitlement.
   */
  async initiateGatewayRefund(record: any, amount: number, reason: string) {
    if (!record?.paymentId) {
      throw new BadRequestException('Payment has no Razorpay payment ID');
    }
    const remaining = Math.max(0, Number(record.amount) - Number(record.refundedTotal || 0));
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > remaining) {
      throw new BadRequestException(
        `Refund amount must be between 1 paise and the refundable balance (${this.amountLabel(remaining)})`,
      );
    }
    try {
      return await this.client().payments.refund(record.paymentId, {
        amount: Math.round(Number(amount)),
        notes: {
          orderId: record.orderId,
          reason: String(reason || 'Refunded by administrator').slice(0, 200),
        },
      });
    } catch (error: any) {
      this.logger.error(`Razorpay refund failed for ${record.orderId}: ${error?.message || error}`);
      const wrapped: any = new ServiceUnavailableException(
        `Razorpay refund failed: ${error?.error?.description || error?.message || 'request failed'}`,
      );
      wrapped.statusCode = Number(error?.statusCode || error?.error?.statusCode || 0);
      throw wrapped;
    }
  }

  /**
   * Applies a Razorpay refund object that is already verified as `processed`.
   * Cumulative refunds are tracked in refundedTotal; only a fully refunded
   * payment has its document entitlement revoked. Applying the same refund
   * twice is idempotent (the Razorpay refund ID is remembered).
   */
  async applyVerifiedRefund(record: any, refund: any) {
    const fresh = await this.prisma.documentPayment.findUnique({ where: { id: record.id } });
    if (!fresh) throw new NotFoundException('Payment record not found');

    const amount = Number(refund?.amount) > 0 ? Number(refund.amount) : Number(fresh.amount);
    const alreadyCounted =
      Boolean(refund?.id) &&
      fresh.refundId === refund.id &&
      Number(fresh.refundAmount || 0) === amount;
    const refundedTotal = Math.min(
      Number(fresh.amount),
      Number(fresh.refundedTotal || 0) + (alreadyCounted ? 0 : amount),
    );
    const fullyRefunded = refundedTotal >= Number(fresh.amount);
    const appliedAt = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.documentPayment.update({
        where: { id: fresh.id },
        data: {
          status: fullyRefunded ? STATUS.REFUNDED : STATUS.SUCCESSFUL,
          refundId: refund?.id || fresh.refundId,
          refundAmount: amount,
          refundedTotal,
          refundedAt: fullyRefunded ? appliedAt : fresh.refundedAt,
          gatewayStatus: fullyRefunded ? 'refunded' : 'partially_refunded',
        },
      });
      if (fullyRefunded) {
        await tx.document.update({
          where: { id: fresh.documentId },
          data: { paymentStatus: 'REFUNDED' },
        });
      }
      if (refund?.id) {
        await tx.refundRequest.updateMany({
          where: { razorpayRefundId: refund.id },
          data: {
            status: 'PROCESSED',
            processedAmount: amount,
            processedAt: appliedAt,
            refundGatewayStatus: String(refund.status || 'processed'),
            failureReason: null,
          },
        });
      }
      return row;
    });

    return { payment: updated, refundedTotal, fullyRefunded };
  }

  /** Append an immutable payment/refund/download audit record. */
  async auditPaymentEvent(event: {
    action: string;
    entityType: string;
    entityId?: string | null;
    orderId?: string | null;
    paymentId?: string | null;
    refundId?: string | null;
    actorUserId?: string | null;
    actorRole?: string | null;
    actorAdvocateId?: string | null;
    metadata?: any;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    try {
      await this.prisma.paymentAuditLog.create({
        data: {
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId || null,
          orderId: event.orderId || null,
          paymentId: event.paymentId || null,
          refundId: event.refundId || null,
          actorUserId: event.actorUserId || null,
          actorRole: event.actorRole || null,
          actorAdvocateId: event.actorAdvocateId || null,
          metadata: event.metadata ? JSON.stringify(event.metadata).slice(0, 4000) : null,
          ipAddress: event.ipAddress ? String(event.ipAddress).slice(0, 100) : null,
          userAgent: event.userAgent ? String(event.userAgent).slice(0, 500) : null,
        },
      });
    } catch (error: any) {
      this.logger.warn(`Payment audit log failed: ${error?.message || error}`);
    }
  }

  /** Direct admin refund (legacy Payments screen). Only SUPER_ADMIN reaches it. */
  async refundPayment(orderId: string, body: any = {}, actorUserId?: string) {
    if (!(body?.verified === true || body?.verified === 'true')) {
      throw new BadRequestException(
        'You must confirm that you have verified the payment and the refund request.',
      );
    }
    const record = await this.prisma.documentPayment.findUnique({ where: { orderId } });
    if (!record) throw new NotFoundException('Payment order not found');
    if (record.status === STATUS.REFUNDED) {
      return { orderId, status: record.status, alreadyRefunded: true };
    }
    if (record.status !== STATUS.SUCCESSFUL) {
      throw new BadRequestException('Only a successful payment can be refunded');
    }
    if (!record.paymentId) throw new BadRequestException('Payment has no Razorpay payment ID');

    const remaining = Math.max(0, Number(record.amount) - Number(record.refundedTotal || 0));
    const amount = body?.amount ? Math.round(Number(body.amount)) : remaining;
    if (!Number.isFinite(amount) || amount <= 0 || amount > remaining) {
      throw new BadRequestException(
        `Refund amount must be between 1 and ${remaining} paise`,
      );
    }
    const refund = await this.initiateGatewayRefund(record, amount, body?.reason || 'Refunded by administrator');
    const gatewayStatus = String(refund?.status || '').toLowerCase();

    if (gatewayStatus === 'processed') {
      const applied = await this.applyVerifiedRefund(record, refund);
      await this.auditPaymentEvent({
        action: 'REFUND_PROCESSED',
        entityType: 'DocumentPayment',
        entityId: record.id,
        orderId: record.orderId,
        paymentId: record.paymentId,
        refundId: refund?.id,
        actorUserId: actorUserId || null,
        actorRole: 'ADMIN',
        metadata: { amount, gatewayStatus },
      });
      return {
        orderId,
        status: applied.payment.status,
        refundId: refund?.id,
        refundedAt: applied.payment.refundedAt,
        refundedTotal: applied.refundedTotal,
        fullyRefunded: applied.fullyRefunded,
      };
    }

    await this.auditPaymentEvent({
      action: 'REFUND_PROCESSING',
      entityType: 'DocumentPayment',
      entityId: record.id,
      orderId: record.orderId,
      paymentId: record.paymentId,
      refundId: refund?.id,
      actorUserId: actorUserId || null,
      actorRole: 'ADMIN',
      metadata: { amount, gatewayStatus },
    });
    return {
      orderId,
      status: record.status,
      refundId: refund?.id,
      gatewayStatus: gatewayStatus || 'unknown',
      pending: true,
      message: 'Razorpay has not confirmed the refund as processed yet. The purchase remains unchanged until confirmation.',
    };
  }

  // ─── Advocate-facing reads ────────────────────────────────────────────────

  async history(advocateId: string, params: any = {}) {
    const payments = await this.prisma.documentPayment.findMany({
      where: { advocateId },
      include: {
        document: {
          select: {
            id: true,
            name: true,
            category: true,
            type: true,
            originalTemplateId: true,
            templateId: true,
            paymentStatus: true,
            deletedAt: true,
          },
        },
        advocate: { select: { advocateCode: true } },
        refundRequests: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            requestedAmount: true,
            processedAmount: true,
            reason: true,
            adminNote: true,
            razorpayRefundId: true,
            createdAt: true,
            processedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    const templateIds = [
      ...new Set(
        payments
          .map((p) => p.templateId || p.document?.originalTemplateId || p.document?.templateId)
          .filter(Boolean) as string[],
      ),
    ];
    const templates = templateIds.length
      ? await this.prisma.documentTemplate.findMany({
          where: { id: { in: templateIds } },
          select: { id: true, name: true, nameTA: true, advocateId: true, pricingType: true, price: true },
        })
      : [];

    const rows = payments.map((payment) => {
      const template = templates.find(
        (t) =>
          t.id === payment.templateId ||
          t.id === payment.document?.originalTemplateId ||
          t.id === payment.document?.templateId,
      );
      const templateType =
        payment.templateType || (template?.advocateId ? 'CUSTOM' : template ? 'ADMIN' : null);
      const refundRequest = payment.refundRequests?.[0] || null;
      const fullyRefunded = payment.status === STATUS.REFUNDED;
      const downloadAvailable =
        payment.status === STATUS.SUCCESSFUL &&
        (payment.document?.paymentStatus === 'PAID' ||
          payment.document?.paymentStatus === undefined) &&
        !payment.document?.deletedAt;
      return {
        id: payment.id,
        paymentRecordId: payment.id,
        advocateCode: payment.advocate?.advocateCode || null,
        documentId: payment.documentId,
        documentName: payment.document?.name,
        category: payment.document?.category,
        type: payment.document?.type,
        sourceTemplateId: payment.templateId || payment.document?.originalTemplateId || null,
        sourceTemplateName: payment.templateName || template?.name || payment.document?.name || null,
        templateName: payment.templateName || template?.name || payment.document?.name || null,
        templateNameTA: payment.templateNameTA || template?.nameTA || null,
        templateType,
        priceSource:
          payment.priceSource ||
          (templateType === 'CUSTOM'
            ? 'CUSTOM_TEMPLATE'
            : template?.pricingType === 'PAID'
              ? 'TEMPLATE_OVERRIDE'
              : 'ADMIN_TEMPLATE'),
        amount: payment.amount,
        amountLabel: this.amountLabel(payment.amount),
        refundedTotal: payment.refundedTotal,
        refundedTotalLabel: this.amountLabel(payment.refundedTotal),
        currency: payment.currency,
        status: payment.status,
        transactionId: payment.paymentId,
        paymentId: payment.paymentId,
        orderId: payment.orderId,
        method: payment.method,
        receipt: payment.receipt,
        failureReason: payment.failureReason,
        refundId: payment.refundId,
        refundedAt: payment.refundedAt,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
        mode: payment.mode,
        downloadAvailable,
        downloadStatus: fullyRefunded
          ? 'REVOKED'
          : downloadAvailable
            ? 'AVAILABLE'
            : 'NOT_ELIGIBLE',
        documentDeleted: Boolean(payment.document?.deletedAt),
        refundRequest: refundRequest
          ? {
              id: refundRequest.id,
              status: refundRequest.status,
              requestedAmount: refundRequest.requestedAmount,
              requestedAmountLabel: this.amountLabel(refundRequest.requestedAmount),
              processedAmount: refundRequest.processedAmount,
              processedAmountLabel: this.amountLabel(refundRequest.processedAmount),
              reason: refundRequest.reason,
              adminNote: refundRequest.adminNote,
              razorpayRefundId: refundRequest.razorpayRefundId,
              createdAt: refundRequest.createdAt,
              processedAt: refundRequest.processedAt,
            }
          : null,
      };
    });

    const status = String(params.status || '').toUpperCase();
    const templateType = String(params.templateType || '').toUpperCase();
    const search = String(params.search || '').trim().toLowerCase();
    return rows.filter((row) => {
      if (status && row.status !== status) return false;
      if (templateType && row.templateType !== templateType) return false;
      if (search) {
        const haystack = [
          row.templateName,
          row.templateNameTA,
          row.documentName,
          row.orderId,
          row.paymentId,
          row.refundRequest?.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }

  private buildDocumentStatus(document: any) {
    if (!document) {
      return { documentId: null, paymentStatus: null, downloadUnlocked: false, revision: null };
    }
    const dh = document.revisionExpiresAt ? new Date(document.revisionExpiresAt) : null;
    const now = Date.now();
    const revisionExpired = document.paymentStatus === 'PAID' && dh ? dh.getTime() <= now : false;
    const revisionsLeft = Math.max(
      0,
      (Number(document.revisionLimit) || 0) - (Number(document.revisionsUsed) || 0),
    );
    let revisionStatus: 'NONE' | 'ACTIVE' | 'EXHAUSTED' | 'EXPIRED' = 'NONE';
    if (document.paymentStatus === 'PAID') {
      if (revisionExpired) revisionStatus = 'EXPIRED';
      else if (revisionsLeft <= 0) revisionStatus = 'EXHAUSTED';
      else revisionStatus = 'ACTIVE';
    }
    return {
      documentId: document.id,
      paymentStatus: document.paymentStatus,
      downloadUnlocked: document.paymentStatus === 'PAID',
      revision: {
        limit: Number(document.revisionLimit) || 0,
        used: Number(document.revisionsUsed) || 0,
        remaining: revisionsLeft,
        expiresAt: document.revisionExpiresAt,
        windowHours: REVISION_WINDOW_HOURS,
        timeRemainingMs: dh ? Math.max(0, dh.getTime() - now) : 0,
        status: revisionStatus,
        canRevise: revisionStatus === 'ACTIVE',
        newPaymentRequired: document.paymentStatus === 'PAID' && revisionStatus !== 'ACTIVE',
      },
    };
  }

  async documentStatus(advocateId: string, documentId: string) {
    const document = await this.getOwnedDocument(advocateId, documentId);
    const latest = await this.prisma.documentPayment.findFirst({
      where: { documentId },
      orderBy: { createdAt: 'desc' },
    });
    const paid = await this.prisma.documentPayment.findFirst({
      where: { documentId, status: STATUS.SUCCESSFUL },
      orderBy: { paidAt: 'desc' },
    });
    const price = await this.priceForDocument(documentId);
    return {
      ...this.buildDocumentStatus(document),
      price,
      priceLabel: this.amountLabel(price),
      currency: CURRENCY,
      requiresPayment: document.isGenerated && document.paymentStatus !== 'PAID',
      latestPayment: latest
        ? {
            id: latest.id,
            orderId: latest.orderId,
            paymentId: latest.paymentId,
            status: latest.status,
            amount: latest.amount,
            createdAt: latest.createdAt,
            paidAt: latest.paidAt,
            failureReason: latest.failureReason,
          }
        : null,
      paidPayment: paid
        ? {
            id: paid.id,
            orderId: paid.orderId,
            paymentId: paid.paymentId,
            amount: paid.amount,
            paidAt: paid.paidAt,
            receipt: paid.receipt,
          }
        : null,
      revisions: await this.prisma.documentRevision.findMany({
        where: { documentId },
        orderBy: { revisionNo: 'desc' },
        take: 10,
        select: { id: true, revisionNo: true, notes: true, savedAt: true, fileSize: true },
      }),
    };
  }

  async adminHistory() {
    const payments = await this.prisma.documentPayment.findMany({
      include: {
        document: {
          select: {
            id: true,
            name: true,
            category: true,
            paymentStatus: true,
            deletedAt: true,
            originalTemplateId: true,
            templateId: true,
          },
        },
        advocate: {
          select: {
            id: true,
            name: true,
            advocateCode: true,
            barCouncilNumber: true,
            user: { select: { email: true } },
          },
        },
        refundRequests: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, requestedAmount: true, processedAmount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
    return payments.map((payment) => {
      const refundRequest = payment.refundRequests?.[0] || null;
      const fullyRefunded =
        payment.status === STATUS.REFUNDED ||
        (Number(payment.amount) > 0 && Number(payment.refundedTotal || 0) >= Number(payment.amount));
      const downloadAvailable =
        payment.status === STATUS.SUCCESSFUL &&
        payment.document?.paymentStatus === 'PAID' &&
        !payment.document?.deletedAt;
      return {
        id: payment.id,
        documentId: payment.documentId,
        documentName: payment.document?.name,
        category: payment.document?.category,
        advocateId: payment.advocate?.id || null,
        advocateName: payment.advocate?.name,
        advocateEmail: payment.advocate?.user?.email,
        advocateCode: payment.advocate?.advocateCode || null,
        barCouncilNumber: payment.advocate?.barCouncilNumber || null,
        templateId: payment.templateId || payment.document?.originalTemplateId || null,
        templateName: payment.templateName || payment.document?.name || null,
        templateNameTA: payment.templateNameTA || null,
        templateType: payment.templateType || null,
        priceSource: payment.priceSource || null,
        amount: payment.amount,
        amountLabel: this.amountLabel(payment.amount),
        refundedTotal: payment.refundedTotal || 0,
        refundedTotalLabel: this.amountLabel(payment.refundedTotal),
        netAmount: Math.max(0, Number(payment.amount) - Number(payment.refundedTotal || 0)),
        netAmountLabel: this.amountLabel(
          Math.max(0, Number(payment.amount) - Number(payment.refundedTotal || 0)),
        ),
        currency: payment.currency,
        status: payment.status,
        paymentId: payment.paymentId,
        orderId: payment.orderId,
        method: payment.method,
        failureReason: payment.failureReason,
        refundId: payment.refundId,
        refundedAt: payment.refundedAt,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
        mode: payment.mode,
        downloadAvailable,
        downloadStatus: fullyRefunded ? 'REVOKED' : downloadAvailable ? 'AVAILABLE' : 'NOT_ELIGIBLE',
        refundRequest: refundRequest
          ? {
              id: refundRequest.id,
              status: refundRequest.status,
              requestedAmount: refundRequest.requestedAmount,
              processedAmount: refundRequest.processedAmount,
            }
          : null,
      };
    });
  }

  // ─── Platform settings (admin) ────────────────────────────────────────────

  async adminSettings() {
    return this.settings();
  }

  async adminUpdateSettings(userId: string, body: any) {
    // Pricing and sensitive platform configuration are SUPER_ADMIN-only.
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!actor || !actor.isActive || String(actor.role).toUpperCase() !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super administrator can change platform pricing');
    }
    const settings = await this.settings();
    const data: any = {};
    const priceField = (value: any, name: string) => {
      const price = Math.round(Number(value));
      if (!Number.isFinite(price) || price < 0 || price > 100000000) {
        throw new BadRequestException(`${name} must be a paise amount between 0 and 10,00,000`);
      }
      return price;
    };
    if (body.defaultTemplatePrice !== undefined) {
      data.defaultTemplatePrice = priceField(body.defaultTemplatePrice, 'defaultTemplatePrice');
    }
    if (body.advocateTemplateFee !== undefined) {
      data.advocateTemplateFee = priceField(body.advocateTemplateFee, 'advocateTemplateFee');
    }
    if (body.moderationEnabled !== undefined) {
      data.moderationEnabled = body.moderationEnabled === true || body.moderationEnabled === 'true';
    }
    if (body.purchaseAccessDays !== undefined) {
      const days = Math.round(Number(body.purchaseAccessDays));
      if (!Number.isFinite(days) || days < 0 || days > 3650) {
        throw new BadRequestException('purchaseAccessDays must be a whole number between 0 and 3650 (0 = lifetime)');
      }
      data.purchaseAccessDays = days;
    }
    if (body.adminNotificationEmail !== undefined) {
      const email = String(body.adminNotificationEmail || '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('adminNotificationEmail must be a valid email address');
      }
      data.adminNotificationEmail = email || null;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update');
    data.updatedByUserId = userId;

    const updated = await this.prisma.platformSettings.update({ where: { id: settings.id }, data });
    await this.audit(userId, 'PLATFORM_SETTINGS_UPDATED', 'PlatformSettings', updated.id, data);
    return updated;
  }

  private async alreadyPaidResponse(document: any, payment?: any) {
    const status = this.buildDocumentStatus(document);
    const price = await this.priceForDocument(document.id);
    return {
      alreadyPaid: true,
      ...status,
      documentName: document.name,
      orderId: payment?.orderId || document.paymentId || null,
      paymentId: payment?.paymentId || null,
      amount: price,
      amountLabel: this.amountLabel(price),
      currency: CURRENCY,
    };
  }

  private safeEqual(a: string, b: string) {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  private async audit(userId: string, action: string, entity: string, entityId: string, newValues: any) {
    try {
      const actor = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      await this.prisma.auditLog.create({
        data: {
          userId,
          actorRole: actor?.role || 'UNKNOWN',
          result: 'SUCCESS',
          action,
          entity,
          entityId,
          newValues: JSON.stringify(newValues),
        },
      });
    } catch (error: any) {
      this.logger.warn(`Audit log failed: ${error?.message || error}`);
    }
  }
}
