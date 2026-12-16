import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class FinanceService {
  constructor(private prisma: PrismaService) {}

  // Payments
  async addPayment(advocateId: string, dto: any) {
    return this.prisma.payment.create({
      data: {
        advocateId, clientId: dto.clientId || null, caseId: dto.caseId || null,
        description: dto.description, totalAgreedFees: dto.totalAgreedFees || 0,
        amountPaid: dto.amountPaid, paymentDate: new Date(dto.paymentDate),
        method: dto.method || 'CASH', status: dto.status || 'PAID',
        notes: dto.notes, receiptNumber: dto.receiptNumber,
      },
      include: { client: { select: { id: true, name: true } }, case: { select: { id: true, caseNumber: true } } },
    });
  }

  async getPayments(advocateId: string, params: any = {}) {
    const { clientId, caseId, page = 1, limit = 30, from, to } = params;
    const where: any = { advocateId };
    if (clientId) where.clientId = clientId;
    if (caseId) where.caseId = caseId;
    if (from || to) where.paymentDate = { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) };
    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where, include: { client: { select: { id: true, name: true } }, case: { select: { id: true, caseNumber: true } } },
        orderBy: { paymentDate: 'desc' }, skip: (page - 1) * limit, take: Number(limit),
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { data, meta: { total, page, totalPages: Math.ceil(total / limit) } };
  }

  // Expenses
  async addExpense(advocateId: string, dto: any) {
    return this.prisma.expense.create({
      data: { advocateId, description: dto.description, amount: dto.amount, category: dto.category || 'MISC', date: new Date(dto.date), notes: dto.notes },
    });
  }

  async getExpenses(advocateId: string, params: any = {}) {
    const { page = 1, limit = 30, from, to } = params;
    const where: any = { advocateId };
    if (from || to) where.date = { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) };
    const [data, total] = await Promise.all([
      this.prisma.expense.findMany({ where, orderBy: { date: 'desc' }, skip: (page - 1) * limit, take: Number(limit) }),
      this.prisma.expense.count({ where }),
    ]);
    return { data, meta: { total, page, totalPages: Math.ceil(total / limit) } };
  }

  // Summary
  async getSummary(advocateId: string, params: any = {}) {
    const { from, to } = params;
    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from);
    if (to) dateFilter.lte = new Date(to);

    const [payments, expenses, pendingCount] = await Promise.all([
      this.prisma.payment.findMany({
        where: { advocateId, ...(Object.keys(dateFilter).length && { paymentDate: dateFilter }) },
        select: { amountPaid: true, status: true },
      }),
      this.prisma.expense.findMany({
        where: { advocateId, ...(Object.keys(dateFilter).length && { date: dateFilter }) },
        select: { amount: true },
      }),
      this.prisma.payment.count({ where: { advocateId, status: { in: ['PENDING', 'PARTIALLY_PAID'] } } }),
    ]);

    const totalIncome = payments.reduce((s, p) => s + Number(p.amountPaid), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);

    return { totalIncome, totalExpenses, netBalance: totalIncome - totalExpenses, pendingPayments: pendingCount };
  }

  async updatePayment(advocateId: string, id: string, dto: any) {
    return this.prisma.payment.update({ where: { id }, data: dto });
  }

  async deletePayment(advocateId: string, id: string) {
    return this.prisma.payment.delete({ where: { id } });
  }
}

