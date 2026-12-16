import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentPaymentsService } from '../documents/document-payments.service';
import {
  ADMIN_PERMISSIONS,
  SUPER_ADMIN_ONLY_PERMISSIONS,
  effectivePermissions,
  isSuperAdmin,
  normalizePermissions,
} from '../auth/admin-permissions';

const SUCCESS = 'SUCCESSFUL';
const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

function startOfDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
function startOfWeek(date = new Date()) {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1; // Monday start
  d.setDate(d.getDate() - diff);
  return d;
}
function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}
function startOfYear(date = new Date()) {
  return new Date(date.getFullYear(), 0, 1);
}

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private paymentService: DocumentPaymentsService,
  ) {}

  // ─── Dashboard ────────────────────────────────────────────────────────────

  async overview() {
    const now = new Date();
    const [advocateCount, adminTemplates, advocateTemplates, downloads, payments, templateUsage] =
      await Promise.all([
        this.prisma.user.count({ where: { deletedAt: null, role: 'ADVOCATE' } }),
        this.prisma.documentTemplate.count({
          where: { deletedAt: null, scope: 'GLOBAL', advocateId: null },
        }),
        this.prisma.documentTemplate.count({
          where: { deletedAt: null, scope: 'PRIVATE', advocateId: { not: null } },
        }),
        this.prisma.documentDownload.count(),
        this.prisma.documentPayment.findMany({
          select: {
            id: true,
            amount: true,
            status: true,
            paidAt: true,
            refundedAt: true,
            refundAmount: true,
            createdAt: true,
            orderId: true,
            paymentId: true,
            documentId: true,
            document: { select: { id: true, name: true, originalTemplateId: true } },
            advocate: {
              select: { id: true, name: true, user: { select: { email: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.document.groupBy({
          by: ['originalTemplateId'],
          where: { originalTemplateId: { not: null }, deletedAt: null },
          _count: { _all: true },
          orderBy: { _count: { originalTemplateId: 'desc' } },
          take: 10,
        }),
      ]);

    const successful = payments.filter((p) => p.status === SUCCESS);
    const refundedPayments = payments.filter((p) => p.status === 'REFUNDED');
    // Funds are counted as collected both for still-successful payments and
    // for payments that were captured and later refunded; refunds are then
    // subtracted once so net revenue is never double-reduced.
    const captured = payments.filter((p) => p.status === SUCCESS || p.status === 'REFUNDED');
    const revenueSince = (from: Date) => {
      const collected = captured
        .filter((p) => new Date(p.paidAt || p.createdAt) >= from)
        .reduce((acc, p) => acc + Number(p.amount || 0), 0);
      const refunded = refundedPayments
        .filter((p) => new Date((p as any).refundedAt || p.paidAt || p.createdAt) >= from)
        .reduce((acc, p) => acc + Number((p as any).refundAmount ?? p.amount ?? 0), 0);
      return collected - refunded;
    };
    const lifetimeRevenue =
      captured.reduce((acc, p) => acc + Number(p.amount || 0), 0) -
      refundedPayments.reduce((acc, p) => acc + Number((p as any).refundAmount ?? p.amount ?? 0), 0);

    const templateIds = templateUsage.map((t) => t.originalTemplateId).filter(Boolean) as string[];
    const usageTemplates = templateIds.length
      ? await this.prisma.documentTemplate.findMany({
          where: { id: { in: templateIds } },
          select: {
            id: true,
            name: true,
            scope: true,
            advocateId: true,
            pricingType: true,
            price: true,
            downloadCount: true,
            isActive: true,
            listed: true,
          },
        })
      : [];

    const statusCount = (status: string) => payments.filter((p) => p.status === status).length;

    return {
      summary: {
        totalAdvocates: advocateCount,
        adminTemplates,
        advocateTemplates,
        totalTemplates: adminTemplates + advocateTemplates,
        totalDownloads: downloads,
        successfulPayments: successful.length,
        failedPayments: statusCount('FAILED'),
        pendingPayments: statusCount('PENDING') + statusCount('PROCESSING'),
        createdPayments: statusCount('CREATED'),
        cancelledPayments: statusCount('CANCELLED'),
        refundedPayments: statusCount('REFUNDED'),
        todayRevenue: revenueSince(startOfDay(now)),
        todayRevenueLabel: money(revenueSince(startOfDay(now))),
        weekRevenue: revenueSince(startOfWeek(now)),
        weekRevenueLabel: money(revenueSince(startOfWeek(now))),
        monthRevenue: revenueSince(startOfMonth(now)),
        monthRevenueLabel: money(revenueSince(startOfMonth(now))),
        yearRevenue: revenueSince(startOfYear(now)),
        yearRevenueLabel: money(revenueSince(startOfYear(now))),
        lifetimeRevenue,
        lifetimeRevenueLabel: money(lifetimeRevenue),
        currency: 'INR',
      },
      recentTransactions: payments.slice(0, 12).map((p) => this.paymentRow(p)),
      mostUsedTemplates: templateUsage.map((usage) => {
        const template = usageTemplates.find((t) => t.id === usage.originalTemplateId);
        return {
          id: usage.originalTemplateId,
          name: template?.name || 'Deleted template',
          authorType: template?.scope === 'GLOBAL' && !template?.advocateId ? 'admin' : 'advocate',
          pricingType: template?.pricingType,
          price: template?.price,
          priceLabel:
            template?.pricingType === 'PAID' && template?.price
              ? money(template.price)
              : null,
          isActive: template?.isActive ?? false,
          listed: template?.listed ?? false,
          usageCount: usage._count._all,
        };
      }),
    };
  }

  // ─── Revenue & payments ───────────────────────────────────────────────────

  async revenue(params: any = {}) {
    const from = params.from ? new Date(params.from) : null;
    const to = params.to ? new Date(params.to) : null;
    const where: any = {};
    if (from || to) {
      where.createdAt = {
        ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
        ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
      };
    }
    const payments = await this.prisma.documentPayment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: {
        id: true,
        amount: true,
        status: true,
        paidAt: true,
        createdAt: true,
        orderId: true,
        paymentId: true,
        refundId: true,
        refundAmount: true,
        refundedTotal: true,
        refundedAt: true,
        currency: true,
        method: true,
        documentId: true,
        advocateId: true,
        templateName: true,
        templateNameTA: true,
        templateType: true,
        priceSource: true,
        document: { select: { id: true, name: true, originalTemplateId: true } },
        advocate: {
          select: {
            id: true,
            name: true,
            advocateCode: true,
            user: { select: { email: true } },
          },
        },
      },
    });

    const successful = payments.filter((p) => p.status === SUCCESS);
    const refunded = payments.filter((p) => p.status === 'REFUNDED');
    // Captured money includes payments that later got refunded; refunds are
    // subtracted exactly once below.
    const captured = payments.filter((p) => p.status === SUCCESS || p.status === 'REFUNDED');
    const gross = captured.reduce((a, p) => a + Number(p.amount || 0), 0);
    const refundOf = (p: any) => {
      const total = Number(p.refundedTotal || 0);
      if (total > 0) return total;
      return p.status === 'REFUNDED' ? Number(p.refundAmount ?? p.amount ?? 0) : 0;
    };
    const refundedAmount = captured.reduce((a, p) => a + refundOf(p), 0);
    const net = gross - refundedAmount;

    const now = new Date();
    // Net collection for a period = captured in that period − refunds issued
    // in that period. Refunded payments stay in `captured` (they did collect
    // money) so the subtraction is not applied twice.
    const since = (d: Date) => {
      const collected = captured
        .filter((p) => new Date(p.paidAt || p.createdAt) >= d)
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      const refundedInPeriod = captured
        .filter((p) => refundOf(p) > 0)
        .filter((p) => new Date(p.refundedAt || p.paidAt || p.createdAt) >= d)
        .reduce((a, p) => a + refundOf(p), 0);
      return collected - refundedInPeriod;
    };

    const templateIds = [
      ...new Set(
        captured
          .map((p) => p.document?.originalTemplateId)
          .filter(Boolean) as string[],
      ),
    ];
    const templates = templateIds.length
      ? await this.prisma.documentTemplate.findMany({
          where: { id: { in: templateIds } },
          select: { id: true, name: true, scope: true, advocateId: true },
        })
      : [];

    const byTemplate = new Map<string, { templateId: string; name: string; authorType: string; amount: number; count: number }>();
    const byAdvocate = new Map<string, { advocateId: string; name: string; email: string; amount: number; count: number }>();

    for (const p of captured as any[]) {
      const templateId = p.document?.originalTemplateId || p.templateId || null;
      if (templateId) {
        const template = templates.find((t) => t.id === templateId);
        const row =
          byTemplate.get(templateId) ||
          {
            templateId,
            name: p.templateName || template?.name || 'Deleted template',
            authorType:
              p.templateType === 'CUSTOM'
                ? 'advocate'
                : p.templateType === 'ADMIN'
                  ? 'admin'
                  : template?.scope === 'GLOBAL' && !template?.advocateId
                    ? 'admin'
                    : 'advocate',
            amount: 0,
            count: 0,
          };
        row.amount += Number(p.amount || 0) - refundOf(p);
        row.count += 1;
        byTemplate.set(templateId, row);
      }
      const advocateId = p.advocateId || p.advocate?.id || 'unknown';
      const row =
        byAdvocate.get(advocateId) || {
          advocateId,
          advocateCode: p.advocate?.advocateCode || null,
          name: p.advocate?.name || 'Unknown advocate',
          email: p.advocate?.user?.email || '',
          amount: 0,
          count: 0,
        };
      row.amount += Number(p.amount || 0) - refundOf(p);
      row.count += 1;
      byAdvocate.set(advocateId, row);
    }

    // Split net revenue between admin/global templates and custom templates
    // using the immutable snapshot captured at purchase time.
    const revenueSplit = { admin: 0, custom: 0, unknown: 0 };
    for (const p of captured) {
      const amount = Number(p.amount || 0) - refundOf(p);
      if (p.templateType === 'CUSTOM') revenueSplit.custom += amount;
      else if (p.templateType === 'ADMIN') revenueSplit.admin += amount;
      else {
        const template = templates.find((t) => t.id === p.document?.originalTemplateId);
        if (template && !template.advocateId) revenueSplit.admin += amount;
        else if (template?.advocateId) revenueSplit.custom += amount;
        else revenueSplit.unknown += amount;
      }
    }

    // 30-day net collection series.
    const daily: { date: string; amount: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
      const collected = captured
        .filter((p) => {
          const at = new Date(p.paidAt || p.createdAt);
          return at >= day && at < next;
        })
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      const refundedToday = captured
        .filter((p) => refundOf(p) > 0)
        .filter((p) => {
          const at = new Date(p.refundedAt || p.paidAt || p.createdAt);
          return at >= day && at < next;
        })
        .reduce((a, p) => a + refundOf(p), 0);
      daily.push({ date: day.toISOString().slice(0, 10), amount: collected - refundedToday });
    }

    return {
      summary: {
        grossAmount: gross,
        grossLabel: money(gross),
        refundedAmount,
        refundedLabel: money(refundedAmount),
        netAmount: net,
        netLabel: money(net),
        adminRevenue: revenueSplit.admin,
        adminRevenueLabel: money(revenueSplit.admin),
        customRevenue: revenueSplit.custom,
        customRevenueLabel: money(revenueSplit.custom),
        unknownRevenue: revenueSplit.unknown,
        unknownRevenueLabel: money(revenueSplit.unknown),
        today: since(startOfDay(now)),
        todayLabel: money(since(startOfDay(now))),
        week: since(startOfWeek(now)),
        weekLabel: money(since(startOfWeek(now))),
        month: since(startOfMonth(now)),
        monthLabel: money(since(startOfMonth(now))),
        year: since(startOfYear(now)),
        yearLabel: money(since(startOfYear(now))),
        lifetime: net,
        lifetimeLabel: money(net),
        successfulPayments: successful.length,
        failedPayments: payments.filter((p) => p.status === 'FAILED').length,
        pendingPayments: payments.filter((p) => ['PENDING', 'PROCESSING'].includes(p.status)).length,
        cancelledPayments: payments.filter((p) => p.status === 'CANCELLED').length,
        refunds: payments.filter((p) => refundOf(p) > 0 || p.status === 'REFUNDED').length,
        refundedPayments: refunded.length,
        currency: 'INR',
      },
      byTemplate: [...byTemplate.values()]
        .map((r) => ({ ...r, amountLabel: money(r.amount) }))
        .sort((a, b) => b.amount - a.amount),
      byAdvocate: [...byAdvocate.values()]
        .map((r) => ({ ...r, amountLabel: money(r.amount) }))
        .sort((a, b) => b.amount - a.amount),
      daily,
      transactions: payments.map((p) => this.paymentRow(p)),
    };
  }

  async payments(params: any = {}) {
    const where: any = {};
    if (params.status) where.status = String(params.status).toUpperCase();
    if (params.search) {
      // Search only business identifiers and public metadata. Private
      // working-copy titles are never queried, because matching on them would
      // let an administrator infer confidential document names.
      where.OR = [
        { orderId: { contains: String(params.search) } },
        { paymentId: { contains: String(params.search) } },
        { templateName: { contains: String(params.search) } },
        { advocate: { name: { contains: String(params.search) } } },
      ];
    }
    if (params.from || params.to) {
      where.createdAt = {
        ...(params.from ? { gte: new Date(params.from) } : {}),
        ...(params.to ? { lte: new Date(params.to) } : {}),
      };
    }
    const rows = await this.prisma.documentPayment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(params.limit) || 500, 2000),
      include: {
        document: { select: { id: true, name: true, originalTemplateId: true } },
        advocate: {
          select: {
            id: true,
            name: true,
            advocateCode: true,
            user: { select: { email: true } },
          },
        },
      },
    });
    return rows.map((p) => this.paymentRow(p));
  }

  paymentRow(p: any) {
    const refundedTotal =
      Number(p.refundedTotal || 0) ||
      (p.status === 'REFUNDED' ? Number(p.refundAmount ?? p.amount ?? 0) : 0);
    return {
      id: p.id,
      amount: p.amount,
      amountLabel: money(p.amount),
      refundedTotal,
      refundedTotalLabel: money(refundedTotal),
      netAmount: Math.max(0, Number(p.amount || 0) - refundedTotal),
      netAmountLabel: money(Math.max(0, Number(p.amount || 0) - refundedTotal)),
      currency: p.currency || 'INR',
      status: p.status,
      gatewayStatus: p.gatewayStatus,
      orderId: p.orderId,
      paymentId: p.paymentId,
      transactionId: p.paymentId,
      method: p.method,
      receipt: p.receipt,
      failureReason: p.failureReason,
      refundId: p.refundId,
      refundAmount: p.refundAmount,
      refundedAt: p.refundedAt,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
      documentId: p.documentId || p.document?.id,
      // Deliberately no advocate-authored document name. Administrative views
      // must never expose private working-copy titles (which can contain
      // client or opposing-party names). Template metadata is safe to show.
      documentName: null,
      privateDocumentRedacted: true,
      templateId: p.templateId || p.document?.originalTemplateId || null,
      // Only the immutable template-name snapshot is safe. Falling back to the
      // document name would expose the advocate's private working-copy title
      // (which may contain client or opposing-party names).
      templateName: p.templateName || null,
      templateNameTA: p.templateNameTA || null,
      templateType: p.templateType || null,
      priceSource: p.priceSource || null,
      advocateId: p.advocateId || p.advocate?.id,
      advocateName: p.advocate?.name,
      advocateEmail: p.advocate?.user?.email,
      advocateCode: p.advocate?.advocateCode || null,
    };
  }

  async exportRevenueCsv(params: any = {}) {
    const rows = await this.payments({ ...params, limit: 5000 });
    const header = [
      'Transaction ID',
      'Order ID',
      'Payment ID',
      'Advocate Code',
      'Advocate',
      'Advocate Email',
      'Template Name',
      'Template Name (Tamil)',
      'Template Type',
      'Template ID',
      'Amount (INR)',
      'Refunded (INR)',
      'Net (INR)',
      'Currency',
      'Status',
      'Method',
      'Paid At',
      'Created At',
      'Refund ID',
    ];
    const escape = (value: any) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) =>
      [
        r.id,
        r.orderId,
        r.paymentId,
        r.advocateCode,
        r.advocateName,
        r.advocateEmail,
        r.templateName,
        r.templateNameTA,
        r.templateType,
        r.templateId,
        (Number(r.amount) / 100).toFixed(2),
        (Number(r.refundedTotal) / 100).toFixed(2),
        (Number(r.netAmount) / 100).toFixed(2),
        r.currency,
        r.status,
        r.method,
        r.paidAt ? new Date(r.paidAt).toISOString() : '',
        r.createdAt ? new Date(r.createdAt).toISOString() : '',
        r.refundId,
      ]
        .map(escape)
        .join(','),
    );
    return [header.map(escape).join(','), ...lines].join('\r\n');
  }

  async reconcile(orderId: string) {
    if (!orderId) throw new BadRequestException('orderId is required');
    return this.paymentService.reconcileOrder(orderId);
  }

  async refund(orderId: string, body: any, requesterUserId: string) {
    const requester = await this.prisma.user.findUnique({ where: { id: requesterUserId } });
    if (!requester || String(requester.role).toUpperCase() !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super administrator can issue refunds');
    }
    return this.paymentService.refundPayment(orderId, body, requesterUserId);
  }

  // ─── Platform pricing settings ────────────────────────────────────────────

  async settings() {
    return this.paymentService.adminSettings();
  }

  async updateSettings(userId: string, body: any) {
    return this.paymentService.adminUpdateSettings(userId, body);
  }

  // ─── Advocates ────────────────────────────────────────────────────────────

  async advocates(params: any = {}) {
    const search = String(params.search || '').trim();
    const where: any = {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { email: { contains: search } },
              { advocateProfile: { name: { contains: search } } },
            ],
          }
        : {}),
    };
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: {
        advocateProfile: {
          select: {
            id: true,
            name: true,
            officeMobile: true,
            barCouncilNumber: true,
            enrollmentNumber: true,
            _count: {
              select: { documents: true, documentTemplates: true, documentPayments: true },
            },
          },
        },
      },
    });
    const ids = users.map((u) => u.id);
    const profiles = users.map((u) => u.advocateProfile?.id).filter(Boolean) as string[];
    const paidByAdvocate = profiles.length
      ? await this.prisma.documentPayment.groupBy({
          by: ['advocateId'],
          where: { advocateId: { in: profiles }, status: SUCCESS },
          _sum: { amount: true },
          _count: { _all: true },
        })
      : [];
    const uploadsByAdvocate = profiles.length
      ? await this.prisma.documentTemplate.groupBy({
          by: ['advocateId'],
          where: { advocateId: { in: profiles }, deletedAt: null },
          _count: { _all: true },
        })
      : [];

    return users.map((u) => {
      const profileId = u.advocateProfile?.id;
      const spend = paidByAdvocate.find((p) => p.advocateId === profileId);
      return {
        userId: u.id,
        advocateId: profileId,
        name: u.advocateProfile?.name || u.email,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        isAdmin: ['ADMIN', 'SUPER_ADMIN'].includes(String(u.role).toUpperCase()),
        phone: u.advocateProfile?.officeMobile,
        barCouncilNumber:
          u.advocateProfile?.barCouncilNumber || u.advocateProfile?.enrollmentNumber,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        documents: u.advocateProfile?._count.documents || 0,
        templates: uploadsByAdvocate.find((t) => t.advocateId === profileId)?._count._all || 0,
        successfulPayments: spend?._count._all || 0,
        totalSpend: Number(spend?._sum.amount) || 0,
        totalSpendLabel: money(Number(spend?._sum.amount) || 0),
      };
    });
  }

  async updateAdvocate(requesterUserId: string, userId: string, body: any, req?: any) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Advocate not found');
    const requester = await this.prisma.user.findUnique({ where: { id: requesterUserId } });
    if (!requester) throw new ForbiddenException();
    const requesterSuper = String(requester.role).toUpperCase() === 'SUPER_ADMIN';
    const targetRole = String(target.role).toUpperCase();

    // Administrator accounts are managed exclusively through the
    // Administrator Accounts module. This prevents an ADMIN who only holds
    // `advocates.manage` from suspending/reactivating a SUPER_ADMIN through
    // the advocate endpoint (a privilege-escalation / denial-of-service hole).
    if (!requesterSuper && (targetRole === 'ADMIN' || targetRole === 'SUPER_ADMIN')) {
      throw new ForbiddenException(
        'Only a super administrator can manage another administrator account',
      );
    }
    if (target.id === requester.id && body.isActive !== undefined) {
      throw new BadRequestException('You cannot change your own active status');
    }

    const data: any = {};
    if (body.isActive !== undefined) {
      data.isActive = body.isActive === true || body.isActive === 'true';
      if (!data.isActive) {
        await this.assertNotLastActiveSuperAdmin(target, 'suspend');
      }
      // Suspending or reactivating must revoke every existing session so a
      // token issued before the change can never become valid again.
      data.refreshToken = null;
      data.sessionVersion = { increment: 1 };
      if (!data.isActive) {
        data.failedLoginAttempts = 0;
        data.lockedUntil = null;
      }
    }
    if (body.role !== undefined) {
      if (!requesterSuper) {
        throw new ForbiddenException('Only a super administrator can change account roles');
      }
      if (target.id === requester.id) {
        throw new BadRequestException('You cannot change your own role');
      }
      const role = String(body.role).toUpperCase();
      if (!['ADVOCATE', 'ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(role)) {
        throw new BadRequestException('Invalid role');
      }
      if (target.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN') {
        await this.assertNotLastActiveSuperAdmin(target, 'demote');
      }
      data.role = role;
      // Privilege changes always invalidate every existing session.
      data.refreshToken = null;
      data.sessionVersion = { increment: 1 };
      if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') data.permissions = '[]';
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to update');
    const updated = await this.prisma.user.update({ where: { id: userId }, data });
    await this.audit(requesterUserId, 'ADVOCATE_ACCOUNT_UPDATED', 'User', userId, {
      changes: data,
      previousRole: target.role,
      previousIsActive: target.isActive,
    }, 'SUCCESS', req);
    return {
      userId: updated.id,
      role: updated.role,
      isActive: updated.isActive,
    };
  }

  // ─── Administrator account management ────────────────────────────────────

  permissionCatalogue(admin: any) {
    return {
      id: admin?.id,
      email: admin?.email,
      role: admin?.role,
      permissions: ADMIN_PERMISSIONS,
      granted: effectivePermissions(admin),
      isSuperAdmin: Boolean(admin?.isSuperAdmin),
    };
  }

  async listAdmins(params: any = {}) {
    const search = String(params.search || '').trim();
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        role: { in: ['ADMIN', 'SUPER_ADMIN'] },
        ...(search
          ? {
              OR: [
                { email: { contains: search } },
                { advocateProfile: { name: { contains: search } } },
              ],
            }
          : {}),
      },
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
      take: 500,
      select: {
        id: true,
        email: true,
        role: true,
        permissions: true,
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: true,
        lockedUntil: true,
        createdAt: true,
      },
    });
    const activeSuperAdmins = await this.prisma.user.count({
      where: { role: 'SUPER_ADMIN', isActive: true, deletedAt: null },
    });
    return {
      administrators: users.map((user) => ({
        ...user,
        permissions: normalizePermissions(user.permissions),
        effectivePermissions: effectivePermissions(user),
        isSuperAdmin: String(user.role).toUpperCase() === 'SUPER_ADMIN',
      })),
      activeSuperAdmins,
    };
  }

  async adminActivity(id: string) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true },
    });
    if (!target) throw new NotFoundException('Administrator not found');
    const [audit, security] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { OR: [{ userId: id }, { entityId: id }] },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { user: { select: { email: true, role: true } } },
      }),
      this.prisma.securityEvent.findMany({
        where: { OR: [{ userId: id }, { email: target.email }] },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    return {
      administrator: target,
      audit: audit.map((row) => this.auditRow(row)),
      security: security.map((row) => ({
        id: row.id,
        action: row.action,
        result: row.result,
        reason: row.reason,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
      })),
    };
  }

  async updateAdmin(actor: any, targetId: string, body: any) {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new NotFoundException('Administrator not found');

    const actorSuper = Boolean(actor?.isSuperAdmin);

    if (target.id === actor?.id) {
      throw new ForbiddenException(
        'Administrators cannot change their own role, permissions or active status',
      );
    }
    if (!actorSuper && String(target.role).toUpperCase() === 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super administrator can manage a super administrator');
    }
    if (!actorSuper && body.role !== undefined) {
      const requestedRole = String(body.role).toUpperCase();
      if (requestedRole !== target.role) {
        throw new ForbiddenException('Only a super administrator can change administrator roles');
      }
    }

    const data: any = {};
    let changed = false;

    if (body.role !== undefined) {
      const role = String(body.role).toUpperCase();
      if (!['ADVOCATE', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
        throw new BadRequestException('Invalid administrator role');
      }
      if (role === 'SUPER_ADMIN' && !actorSuper) {
        throw new ForbiddenException('Only a super administrator can grant SUPER_ADMIN');
      }
      if (String(target.role).toUpperCase() === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN') {
        await this.assertNotLastActiveSuperAdmin(target, 'demote');
      }
      data.role = role;
      if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') data.permissions = '[]';
      changed = true;
    }

    if (body.permissions !== undefined) {
      const requested = normalizePermissions(body.permissions);
      if (!actorSuper) {
        const forbidden = requested.filter((permission) =>
          SUPER_ADMIN_ONLY_PERMISSIONS.has(permission),
        );
        if (forbidden.length) {
          throw new ForbiddenException(
            `Only a super administrator can grant: ${forbidden.join(', ')}`,
          );
        }
      }
      data.permissions = JSON.stringify(requested);
      changed = true;
    }

    if (body.isActive !== undefined) {
      const nextActive = body.isActive === true || body.isActive === 'true';
      if (!nextActive) {
        await this.assertNotLastActiveSuperAdmin(target, 'suspend');
      }
      data.isActive = nextActive;
      changed = true;
    }

    if (!changed) throw new BadRequestException('Nothing to update');

    // Any role, permission or suspension change revokes all live sessions.
    data.sessionVersion = { increment: 1 };
    data.refreshToken = null;
    if (body.isActive === false || body.isActive === 'false') {
      data.failedLoginAttempts = 0;
      data.lockedUntil = null;
    }

    const updated = await this.prisma.user.update({ where: { id: targetId }, data });
    await this.audit(
      actor.id,
      String(target.role).toUpperCase() === 'SUPER_ADMIN' ||
        String(updated.role).toUpperCase() === 'SUPER_ADMIN'
        ? 'ADMIN_ROLE_CHANGED'
        : 'ADMIN_ACCOUNT_UPDATED',
      'User',
      targetId,
      {
        previous: {
          role: target.role,
          isActive: target.isActive,
          permissions: normalizePermissions(target.permissions),
        },
        next: {
          role: updated.role,
          isActive: updated.isActive,
          permissions: normalizePermissions(updated.permissions),
        },
      },
      'SUCCESS',
    );

    return {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      isActive: updated.isActive,
      permissions: normalizePermissions(updated.permissions),
      effectivePermissions: effectivePermissions(updated),
      sessionsRevoked: true,
    };
  }

  async revokeAdminSessions(actor: any, targetId: string) {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new NotFoundException('Administrator not found');
    if (!actor?.isSuperAdmin && String(target.role).toUpperCase() === 'SUPER_ADMIN') {
      throw new ForbiddenException('Only a super administrator can revoke a super administrator session');
    }
    await this.prisma.user.update({
      where: { id: targetId },
      data: { refreshToken: null, sessionVersion: { increment: 1 } },
    });
    await this.audit(actor.id, 'ADMIN_SESSIONS_REVOKED', 'User', targetId, {
      targetEmail: target.email,
    });
    return { success: true, sessionsRevoked: true };
  }

  private async assertNotLastActiveSuperAdmin(target: any, action: string) {
    if (String(target.role).toUpperCase() !== 'SUPER_ADMIN') return;
    const activeSuperAdmins = await this.prisma.user.count({
      where: { role: 'SUPER_ADMIN', isActive: true, deletedAt: null },
    });
    if (activeSuperAdmins <= 1) {
      throw new BadRequestException(
        `Cannot ${action} the last active SUPER_ADMIN. Create or activate another SUPER_ADMIN first.`,
      );
    }
  }

  // ─── Documents ────────────────────────────────────────────────────────────

  async documents(params: any = {}) {
    const where: any = {};
    if (params.includeDeleted !== 'true') where.deletedAt = null;
    if (params.search) {
      // Administrative search is limited to account identifiers. Document
      // titles and contents are private work product and are never searched
      // or returned by the admin API.
      where.OR = [
        { advocate: { name: { contains: String(params.search) } } },
        { advocate: { user: { email: { contains: String(params.search) } } } },
      ];
    }
    if (params.paymentStatus) where.paymentStatus = String(params.paymentStatus).toUpperCase();
    if (params.type) where.type = String(params.type).toUpperCase();
    const docs = await this.prisma.document.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 1000,
      include: {
        advocate: { select: { id: true, name: true, user: { select: { email: true } } } },
        template: { select: { id: true, name: true } },
        _count: { select: { downloads: true, payments: true, versions: true } },
      },
    });
    const templateIds = [
      ...new Set(docs.map((d) => d.originalTemplateId).filter(Boolean) as string[]),
    ];
    const templates = templateIds.length
      ? await this.prisma.documentTemplate.findMany({
          where: { id: { in: templateIds } },
          select: { id: true, name: true, scope: true, advocateId: true },
        })
      : [];

    return docs.map((d) => {
      const source = d.originalTemplateId
        ? templates.find((t) => t.id === d.originalTemplateId)
        : null;
      return {
        id: d.id,
        name: 'Private working copy',
        originalName: null,
        type: d.type,
        category: d.category,
        status: d.status,
        paymentStatus: d.paymentStatus,
        paidAt: d.paidAt,
        isGenerated: d.isGenerated,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        deletedAt: d.deletedAt,
        advocate: {
          id: d.advocate?.id,
          name: d.advocate?.name,
          email: d.advocate?.user?.email,
        },
        sourceTemplate: source
          ? { id: source.id, name: source.name, authorType: source.scope === 'GLOBAL' && !source.advocateId ? 'admin' : 'advocate' }
          : null,
        downloadCount: d._count.downloads,
        paymentCount: d._count.payments,
        versionCount: d._count.versions,
      };
    });
  }

  async deleteDocument(userId: string, id: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.deletedAt) return { success: true, alreadyDeleted: true };
    // Soft delete: the working copy disappears from the advocate's list but
    // payment/download/audit records remain intact for financial reporting.
    await this.prisma.document.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED' },
    });
    await this.audit(userId, 'DOCUMENT_ADMIN_DELETED', 'Document', id, {
      advocateId: doc.advocateId,
      // No document title / content is written to the audit log.
    });
    return { success: true, deletedAt: new Date() };
  }

  // ─── Audit & security ─────────────────────────────────────────────────────

  async auditLogs(params: any = {}) {
    const where: any = {};
    if (params.action) where.action = { contains: String(params.action).toUpperCase() };
    if (params.userId) where.userId = String(params.userId);
    if (params.result) where.result = String(params.result).toUpperCase();
    if (params.search) {
      where.OR = [
        { action: { contains: String(params.search) } },
        { entity: { contains: String(params.search) } },
        { user: { email: { contains: String(params.search) } } },
      ];
    }
    const logs = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(params.limit) || 300, 1000),
      include: { user: { select: { email: true, role: true } } },
    });
    return logs.map((row) => this.auditRow(row));
  }

  async securityEvents(params: any = {}) {
    const where: any = {};
    if (params.action) where.action = { contains: String(params.action).toUpperCase() };
    if (params.result) where.result = String(params.result).toUpperCase();
    if (params.email) where.email = { contains: String(params.email).toLowerCase() };
    const rows = await this.prisma.securityEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(params.limit) || 300, 1000),
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      email: row.email,
      userId: row.userId,
      actorRole: row.actorRole,
      result: row.result,
      reason: row.reason,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt,
    }));
  }

  private auditRow(l: any) {
    return {
      id: l.id,
      action: l.action,
      result: l.result || 'SUCCESS',
      entity: l.entity,
      entityId: l.entityId,
      userId: l.userId,
      actorRole: l.actorRole || l.user?.role,
      email: l.user?.email,
      role: l.user?.role,
      newValues: l.newValues,
      ipAddress: l.ipAddress,
      userAgent: l.userAgent,
      createdAt: l.createdAt,
    };
  }

  async securitySummary() {
    const [admins, locked, mfa, recentFailures] = await Promise.all([
      this.prisma.user.findMany({
        where: { deletedAt: null, role: { in: ['ADMIN', 'SUPER_ADMIN'] } },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          mfaEnabled: true,
          lastLoginAt: true,
          lockedUntil: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.user.count({ where: { lockedUntil: { gt: new Date() } } }),
      this.prisma.user.count({ where: { mfaEnabled: true } }),
      this.prisma.auditLog.count({
        where: {
          action: { in: ['ADMIN_LOGIN_FAILED', 'ADMIN_MFA_FAILED', 'ADMIN_LOGIN_DENIED'] },
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);
    return {
      administrators: admins,
      lockedAccounts: locked,
      mfaEnabledAccounts: mfa,
      failedAdminLoginsLast24h: recentFailures,
      bootstrapDisabled: Boolean(
        String(process.env.ADMIN_BOOTSTRAP_DISABLED || '').toLowerCase() === 'true',
      ),
    };
  }

  private async audit(
    userId: string,
    action: string,
    entity: string,
    entityId: string | null,
    values: any,
    result = 'SUCCESS',
    req?: any,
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
          entity,
          entityId: entityId || undefined,
          newValues: JSON.stringify(values || {}).slice(0, 4000),
          ipAddress: req?.ip,
          userAgent: req?.headers?.['user-agent']
            ? String(req.headers['user-agent']).slice(0, 500)
            : undefined,
        },
      });
    } catch {
      // Audit logging must never break the admin action.
    }
  }
}
