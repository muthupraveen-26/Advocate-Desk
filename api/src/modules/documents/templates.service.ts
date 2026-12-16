import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { DocxEngineService, DOCX_MIME, placeholderLabel } from './docx-engine.service';
import * as path from 'path';

export const DEFAULT_CATEGORIES = [
  { name: 'Main Petition', nameTA: 'முதல் மனு', icon: 'scale', description: 'Plaint, main petition and original proceedings' },
  { name: 'Interlocutory Application (I.A.)', nameTA: 'இடைக்கால மனு', icon: 'file-plus', description: 'Interim and interlocutory applications' },
  { name: 'Affidavit', nameTA: 'உறுதிமொழி', icon: 'file-check', description: 'Sworn statements and supporting affidavits' },
  { name: 'Counter Affidavit', nameTA: 'எதிர் உறுதிமொழி', icon: 'file-x', description: 'Reply affidavits opposing an application' },
  { name: 'Counter Petition', nameTA: 'எதிர் மனு', icon: 'file-x', description: 'Counter claims and objections' },
  { name: 'Written Statement', nameTA: 'எழுத்துப்பூர்வ பதில்', icon: 'file-text', description: 'Defence and written statements' },
  { name: 'Appeal Petition', nameTA: 'மேல்முறையீட்டு மனு', icon: 'gavel', description: 'Appeals and revision petitions' },
  { name: 'Grounds of Appeal', nameTA: 'மேல்முறையீட்டு காரணங்கள்', icon: 'list', description: 'Grounds and memorandum of appeal' },
  { name: 'Legal Notice', nameTA: 'சட்ட அறிவிப்பு', icon: 'mail', description: 'Statutory and demand notices' },
  { name: 'Reply Notice', nameTA: 'பதில் அறிவிப்பு', icon: 'reply', description: 'Replies to legal notices' },
  { name: 'Memo', nameTA: 'குறிப்பு', icon: 'clipboard', description: 'Memos, calculations and office notes' },
  { name: 'Other Documents', nameTA: 'இதர ஆவணங்கள்', icon: 'folder', description: 'Any other draft or filing' },
];

@Injectable()
export class TemplatesService implements OnModuleInit {
  /** Cached admin-controlled fee for advocate-owned template working copies. */
  private advocateTemplateFee = 1000;

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private docx: DocxEngineService,
  ) {}

  async onModuleInit() {
    try {
      const settings = await this.prisma.platformSettings.findUnique({ where: { id: 'default' } });
      if (settings && Number(settings.advocateTemplateFee) > 0) {
        this.advocateTemplateFee = Number(settings.advocateTemplateFee);
      }
    } catch {
      // Settings row is created on demand.
    }
    try {
      // Categories are seeded for the selector UI; templates are never
      // auto-created — the library only ever contains templates uploaded
      // from the admin portal or by the advocate themselves.
      await this.seedCategories();
    } catch (error) {
      // Database may not be ready during a cold start; migrations handle the rest.
      console.warn('Template seeding skipped:', (error as any)?.message || error);
    }
  }

  async seedCategories() {
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const cat = DEFAULT_CATEGORIES[i];
      const existing = await this.prisma.templateCategory.findUnique({ where: { name: cat.name } });
      if (!existing) {
        await this.prisma.templateCategory.create({
          data: { ...cat, sortOrder: i, isDefault: true, color: '#C5A15B' },
        });
      }
    }
  }

  async categories(advocateId: string) {
    const categories = await this.prisma.templateCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const templates = await this.prisma.documentTemplate.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { scope: 'GLOBAL', assignedToAll: true },
          { advocateId },
        ],
      },
      select: { categoryId: true, category: true, scope: true },
    });
    return categories.map((category) => ({
      ...category,
      templateCount: templates.filter(
        (t) => t.categoryId === category.id || t.category === category.name,
      ).length,
    }));
  }

  async list(advocateId: string, params: any = {}) {
    const { categoryId, category, search, scope, view, authorType, exact } = params;
    const where: any = { deletedAt: null, AND: [] as any[] };

    if (view === 'marketplace') {
      // Marketplace visibility:
      //  - ADMIN (GLOBAL) templates follow the existing platform publication
      //    rules (active + assigned to all).
      //  - A personal (PRIVATE) template is visible ONLY to its owner. The
      //    ownership predicate is added in SQL here, so an advocate can never
      //    see another advocate's upload even by tampering with query params.
      //  - Deleted/archived personal templates drop out automatically because
      //    `deletedAt: null` is always applied and `isActive: true` is required.
      if (authorType === 'advocate') {
        // "My Templates" filter: owner-only personal templates, never global.
        where.AND.push({ scope: 'PRIVATE', advocateId, isActive: true });
      } else if (authorType === 'admin') {
        where.AND.push({ scope: 'GLOBAL', isActive: true, assignedToAll: true });
      } else {
        where.AND.push({
          OR: [
            { scope: 'GLOBAL', isActive: true, assignedToAll: true },
            { scope: 'PRIVATE', advocateId, isActive: true },
          ],
        });
      }
      if (params.exact === 'true') {
        where.AND.push({ name: { equals: search } });
      }
    } else {
      // Default library view: global templates + the advocate's own private
      // templates. Private templates are never visible to anyone else.
      where.AND.push({
        OR: [{ scope: 'GLOBAL', isActive: true, assignedToAll: true }, { advocateId }],
      });
      if (scope === 'private') {
        where.AND.length = 0;
        where.AND.push({ advocateId });
      }
      if (scope === 'global') {
        where.AND.length = 0;
        where.AND.push({ scope: 'GLOBAL', isActive: true });
      }
    }
    if (categoryId) where.AND.push({ categoryId });
    if (category) where.AND.push({ category });
    if (search && params.exact !== 'true' && !exact) {
      // Bilingual search: match either the English or Tamil template name.
      // SQLite's LIKE (used by Prisma `contains`) is case-insensitive for
      // English; Tamil Unicode matching is exact codepoint contains.
      where.AND.push({
        OR: [
          { name: { contains: String(search) } },
          { nameTA: { contains: String(search) } },
        ],
      });
    }

    const templates = await this.prisma.documentTemplate.findMany({
      where,
      include: { advocate: { include: { user: { select: { email: true } } } } },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });

    // Requirements: when a user searches for a template name the exact match
    // must surface first — never a generated substitute.
    const query = String(search || '').trim().toLowerCase();
    await this.refreshPricing();
    const rows = templates.map((t) => this.serialize(t, advocateId));
    if (query) {
      const rank = (row: any) => {
        const en = String(row.name || '').trim().toLowerCase();
        const ta = String(row.nameTA || '').trim().toLowerCase();
        if (en === query || ta === query) return 3;
        if (en.startsWith(query) || ta.startsWith(query)) return 2;
        if (en.includes(query) || ta.includes(query)) return 1;
        return 0;
      };
      rows.sort((a, b) => {
        const diff = rank(b) - rank(a);
        if (diff !== 0) return diff;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    }
    return rows;
  }

  async adminList(params: any = {}) {
    const { search, authorType, moderation, listing } = params;
    // Phase 1: administrators manage platform (GLOBAL) templates only.
    // Advocate personal templates are private and are never listed here.
    if (authorType === 'advocate') return [];
    const where: any = { deletedAt: null, scope: 'GLOBAL', AND: [] as any[] };
    if (search) {
      where.AND.push({
        OR: [
          { name: { contains: String(search) } },
          { nameTA: { contains: String(search) } },
        ],
      });
    }
    if (authorType === 'admin') where.AND.push({ scope: 'GLOBAL' });
    if (moderation === 'pending') where.AND.push({ moderationStatus: 'PENDING' });
    if (moderation === 'approved') where.AND.push({ moderationStatus: 'APPROVED' });
    if (moderation === 'rejected') where.AND.push({ moderationStatus: 'REJECTED' });
    if (listing === 'listed') where.AND.push({ listed: true });
    if (listing === 'unlisted') where.AND.push({ listed: false });

    const templates = await this.prisma.documentTemplate.findMany({
      where,
      include: { advocate: { include: { user: { select: { email: true } } } } },
      orderBy: [{ updatedAt: 'desc' }],
    });
    return templates.map((t) => this.serialize(t, null));
  }

  // Marketplace helpers shared by the admin dashboard.

  /** Count of advocate-submitted templates awaiting a moderation decision. */
  async adminPendingCount() {
    return this.prisma.documentTemplate.count({
      where: { deletedAt: null, scope: 'PRIVATE', listed: true, moderationStatus: 'PENDING' },
    });
  }

  async adminCategories() {
    const categories = await this.prisma.templateCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const counts = await this.prisma.documentTemplate.groupBy({
      by: ['categoryId'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    return categories.map((category) => ({
      ...category,
      templateCount:
        counts.find((c) => c.categoryId === category.id)?._count._all || 0,
    }));
  }

  async get(advocateId: string | null, id: string, allowAdmin = false) {
    const template = await this.prisma.documentTemplate.findFirst({
      where: { id, deletedAt: null },
      include: { advocate: { include: { user: { select: { email: true } } } } },
    });
    if (!template) throw new NotFoundException('Template not found');
    const isGlobal = template.scope === 'GLOBAL';
    if (!isGlobal && !allowAdmin && template.advocateId !== advocateId) {
      // Personal templates are strictly owner-only. They are never exposed
      // through the marketplace, other advocates' searches or admin listings.
      throw new NotFoundException('Template not found');
    }
    if (isGlobal && !allowAdmin && !template.isActive) {
      throw new NotFoundException('Template is not active');
    }
    return template;
  }

  /** Detail view with the admin-controlled platform fee attached. */
  async getSerialized(advocateId: string | null, id: string, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    await this.refreshPricing();
    return this.serialize(template, advocateId);
  }

  private async refreshPricing() {
    try {
      const settings = await this.prisma.platformSettings.findUnique({ where: { id: 'default' } });
      if (settings && Number(settings.advocateTemplateFee) > 0) {
        this.advocateTemplateFee = Number(settings.advocateTemplateFee);
      }
    } catch {
      // Keep the cached value.
    }
  }

  async download(advocateId: string | null, id: string, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    // The uploaded master DOCX is never handed out directly: users get an
    // independent working copy via /documents/generate and pay for the final
    // download. Only the owner (their own private template) or an admin may
    // fetch the original file for backup/replacement purposes.
    if (!allowAdmin) {
      if (template.scope === 'GLOBAL' || template.advocateId !== advocateId) {
        throw new ForbiddenException(
          'The original template file is protected. Open it to create your own editable working copy.',
        );
      }
    }
    await this.prisma.documentTemplate.update({
      where: { id: template.id },
      data: { downloadCount: { increment: 1 } },
    });
    return {
      buffer: this.storage.getFileBuffer(template.storageKey),
      name: template.originalName || `${template.name}.docx`,
      mime: template.mimeType,
    };
  }

  async preview(advocateId: string | null, id: string, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    const buffer = this.storage.getFileBuffer(template.storageKey);
    return {
      id: template.id,
      name: template.name,
      html: await this.docx.toHtml(buffer),
      placeholders: JSON.parse(template.placeholders || '[]'),
    };
  }

  async placeholders(advocateId: string, id: string, ctx: any = {}) {
    const template = await this.get(advocateId, id);
    const buffer = this.storage.getFileBuffer(template.storageKey);
    let keys = this.docx.listPlaceholders(buffer);
    if (!keys.length) keys = JSON.parse(template.placeholders || '[]');
    const defaults = await this.buildPrefill(advocateId, ctx, template);
    return {
      templateId: template.id,
      templateName: template.name,
      category: template.categoryId,
      fields: keys.map((key) => ({
        key,
        label: placeholderLabel(key),
        value: defaults[key] ?? '',
        source: defaults[`__source_${key}`] || 'manual',
      })),
    };
  }

  async buildPrefill(advocateId: string, ctx: any = {}, template?: any) {
    const values: Record<string, string> = {};
    const profile = await this.prisma.advocateProfile.findUnique({
      where: { id: advocateId },
      include: { user: { select: { email: true } } },
    });
    const fmtDate = (date?: Date | null) =>
      date
        ? new Date(date).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          })
        : '';
    const today = fmtDate(new Date());

    if (profile) {
      this.set(values, 'ADVOCATE_NAME', profile.name, 'advocate');
      this.set(values, 'ADVOCATE_BAR_COUNCIL', profile.barCouncilNumber || profile.enrollmentNumber, 'advocate');
      this.set(values, 'ADVOCATE_ADDRESS', profile.officeAddress, 'advocate');
      this.set(values, 'ADVOCATE_PHONE', profile.officeMobile || profile.officePhone, 'advocate');
      this.set(values, 'ADVOCATE_EMAIL', profile.officeEmail || profile.user?.email, 'advocate');
    }
    this.set(values, 'DOCUMENT_DATE', today, 'system');
    this.set(values, 'YEAR', String(new Date().getFullYear()), 'system');
    this.set(values, 'DOCUMENT_TITLE', template?.name || 'Document', 'template');

    let caseRecord: any = null;
    if (ctx.caseId) {
      caseRecord = await this.prisma.case.findFirst({
        where: { id: ctx.caseId, advocateId, deletedAt: null },
        include: {
          court: true,
          clientCases: { include: { client: true } },
        },
      });
    }
    if (caseRecord) {
      this.set(values, 'CASE_NUMBER', caseRecord.caseNumber, 'case');
      this.set(values, 'CASE_TITLE', caseRecord.caseTitle, 'case');
      this.set(values, 'CNR_NUMBER', caseRecord.cnrNumber, 'case');
      this.set(values, 'FILING_NUMBER', caseRecord.filingNumber, 'case');
      this.set(values, 'PETITIONER_NAME', caseRecord.petitionerName, 'case');
      this.set(values, 'RESPONDENT_NAME', caseRecord.respondentName, 'case');
      this.set(values, 'OPPOSITE_ADVOCATE', caseRecord.oppositePartyAdvocate, 'case');
      this.set(values, 'CASE_DATE', fmtDate(caseRecord.filingDate || caseRecord.createdAt), 'case');
      this.set(values, 'COURT_NAME', caseRecord.court?.name, 'case');
      this.set(values, 'COURT_LOCATION', caseRecord.court?.location || caseRecord.court?.district, 'case');
      const client = caseRecord.clientCases?.find((cc: any) => cc.isPrimary)?.client || caseRecord.clientCases?.[0]?.client;
      if (client) {
        this.set(values, 'CLIENT_NAME', client.name, 'client');
        this.set(values, 'CLIENT_ADDRESS', client.address, 'client');
        this.set(values, 'CLIENT_PHONE', client.phone, 'client');
      }
    }

    if (ctx.clientId) {
      const client = await this.prisma.client.findFirst({
        where: { id: ctx.clientId, advocateId, deletedAt: null },
      });
      if (client) {
        this.set(values, 'CLIENT_NAME', client.name, 'client');
        this.set(values, 'CLIENT_ADDRESS', client.address, 'client');
        this.set(values, 'CLIENT_PHONE', client.phone, 'client');
      }
    }

    return values;
  }

  private set(values: Record<string, string>, key: string, value: any, source: string) {
    if (value === undefined || value === null || value === '') return;
    if (values[key]) return;
    values[key] = String(value);
    values[`__source_${key}`] = source;
  }

  async createPrivate(advocateId: string, userId: string, file: Express.Multer.File, body: any) {
    // Personal templates are owned by an AdvocateProfile. Accounts without one
    // (e.g. administrators) would otherwise hit a foreign-key violation and get
    // an opaque 500; guide them to the correct upload path instead.
    const owner = await this.prisma.advocateProfile.findUnique({
      where: { id: advocateId },
      select: { id: true },
    });
    if (!owner) {
      throw new ForbiddenException(
        'Personal template uploads require an advocate account. ' +
          'Administrators can publish platform templates at Admin > Templates.',
      );
    }
    this.assertDocx(file);
    const name = String(body.name || path.parse(file.originalname || 'template').name)
      .trim()
      .slice(0, 180);
    if (!name) throw new BadRequestException('An English template name is required');
    const nameTA = this.optionalName(body.nameTA, 180);
    const { key, size } = await this.storage.saveFile(
      file.buffer,
      file.originalname,
      advocateId,
      DOCX_MIME,
    );
    const placeholders = this.docx.listPlaceholders(file.buffer);

    // Advocate template uploads are FREE and strictly PRIVATE. `listed` is
    // never trusted from the client: personal templates cannot be published
    // to any shared marketplace in Phase 1.
    const template = await this.prisma.documentTemplate.create({
      data: {
        advocateId,
        scope: 'PRIVATE',
        categoryId: body.categoryId || null,
        name,
        nameTA,
        category: body.category || '',
        description: this.optionalText(body.description, 4000),
        originalName: file.originalname,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        placeholderCount: this.docx.countPlaceholders(file.buffer),
        placeholders: JSON.stringify(placeholders),
        isActive: true,
        assignedToAll: false,
        listed: false,
        moderationStatus: 'NOT_REQUIRED',
        moderationNote: null,
        pricingType: 'FREE',
        price: null,
        version: 1,
        createdByUserId: userId,
      },
    });
    await this.prisma.templateVersion.create({
      data: {
        templateId: template.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        notes: 'Initial upload',
        createdByUserId: userId,
      },
    });
    return this.serialize(template, advocateId);
  }

  async createGlobal(userId: string, file: Express.Multer.File, body: any) {
    this.assertDocx(file);
    const name = String(body.name || path.parse(file.originalname || 'template').name)
      .trim()
      .slice(0, 180);
    if (!name) throw new BadRequestException('An English template name is required');
    const nameTA = this.optionalName(body.nameTA, 180);
    const { key, size } = await this.storage.saveFile(
      file.buffer,
      file.originalname,
      'global-templates',
      DOCX_MIME,
    );
    const placeholders = this.docx.listPlaceholders(file.buffer);
    const template = await this.prisma.documentTemplate.create({
      data: {
        advocateId: null,
        scope: 'GLOBAL',
        categoryId: body.categoryId || null,
        name,
        nameTA,
        category: body.category || '',
        description: this.optionalText(body.description, 4000),
        originalName: file.originalname,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        placeholderCount: this.docx.countPlaceholders(file.buffer),
        placeholders: JSON.stringify(placeholders),
        isActive: body.isActive !== 'false',
        isDefault: body.isDefault === 'true',
        assignedToAll: body.assignedToAll !== 'false',
        pricingType: String(body.pricingType || 'FREE').toUpperCase() === 'PAID' ? 'PAID' : 'FREE',
        price: Number(body.price) > 0 ? Math.round(Number(body.price)) : null,
        listed: true,
        moderationStatus: 'NOT_REQUIRED',
        version: 1,
        createdByUserId: userId,
      },
    });
    await this.prisma.templateVersion.create({
      data: {
        templateId: template.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        notes: 'Initial upload',
        createdByUserId: userId,
      },
    });
    return this.serialize(template, null);
  }

  async update(advocateId: string | null, userId: string, id: string, body: any, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    const isGlobal = template.scope === 'GLOBAL';
    if (isGlobal && !allowAdmin) throw new ForbiddenException('Only an administrator can edit this template');
    if (!isGlobal && template.advocateId !== advocateId) throw new NotFoundException('Template not found');
    const data: any = {};
    for (const key of ['name', 'description', 'categoryId', 'category']) {
      if (body[key] !== undefined) {
        if (key === 'name') {
          data.name = String(body[key] || '').trim().slice(0, 180) || template.name;
        } else if (key === 'category') {
          data.category = this.optionalText(body[key], 180) || '';
        } else {
          data[key] = this.optionalText(body[key], key === 'description' ? 4000 : 180);
        }
      }
    }
    if (body.nameTA !== undefined) data.nameTA = this.optionalName(body.nameTA, 180);
    if (!allowAdmin && !isGlobal) {
      // The owner may edit descriptive fields and archive/restore their own
      // personal template (isActive). Archiving hides it from the owner's
      // marketplace without deleting the record or its working copies.
      // Pricing, defaults, assignment and scope stay platform-controlled.
      if (body.isActive !== undefined) {
        data.isActive = body.isActive === true || body.isActive === 'true';
      }
      delete data.isDefault;
      delete data.assignedToAll;
    } else {
      if (body.isActive !== undefined) data.isActive = body.isActive === true || body.isActive === 'true';
      if (body.isDefault !== undefined) data.isDefault = body.isDefault === true || body.isDefault === 'true';
      if (body.assignedToAll !== undefined) data.assignedToAll = body.assignedToAll === true || body.assignedToAll === 'true';
    }
    // Pricing is platform-controlled: ONLY an administrator may change a
    // template's price/pricing type. Advocate submissions are always free and
    // their price fields are ignored. For advocate-owned templates the admin
    // configures the platform service fee in Admin Settings, not per uploader.
    if (allowAdmin && !isGlobal) {
      // Admin editing an advocate-owned template must not turn it into a priced
      // marketplace item; fee comes from platform settings.
      delete body.pricingType;
      delete body.price;
    }
    if (allowAdmin && body.pricingType !== undefined) {
      const value = String(body.pricingType).toUpperCase();
      if (!['FREE', 'PAID'].includes(value)) throw new BadRequestException("pricingType must be 'FREE' or 'PAID'");
      data.pricingType = value;
      if (value === 'PAID' && !(Number(body.price) > 0) && !(Number(template.price) > 0)) {
        throw new BadRequestException('Paid templates need a download price greater than zero');
      }
    }
    if (allowAdmin && body.price !== undefined) {
      const price = Math.round(Number(body.price));
      if (!Number.isFinite(price) || price < 0 || price > 10000000) {
        throw new BadRequestException('price must be a paise amount between 0 and 10,00,000');
      }
      // Zero / invalid price degrades to FREE rather than blocking downloads.
      if (price <= 0) {
        data.pricingType = 'FREE';
        data.price = null;
      } else {
        data.price = price;
        if (!body.pricingType && template.pricingType !== 'PAID') data.pricingType = 'PAID';
      }
    }
    data.updatedByUserId = userId;
    if (data.isDefault === true && isGlobal) {
      await this.prisma.documentTemplate.updateMany({
        where: { scope: 'GLOBAL', categoryId: template.categoryId, id: { not: id } },
        data: { isDefault: false },
      });
    }
    const updated = await this.prisma.documentTemplate.update({ where: { id }, data });
    return this.serialize(updated, advocateId);
  }

  async replace(
    advocateId: string | null,
    userId: string,
    id: string,
    file: Express.Multer.File,
    notes: string | undefined,
    allowAdmin = false,
  ) {
    const template = await this.get(advocateId, id, allowAdmin);
    const isGlobal = template.scope === 'GLOBAL';
    if (isGlobal && !allowAdmin) throw new ForbiddenException('Only an administrator can replace this template');
    if (!isGlobal && template.advocateId !== advocateId) throw new NotFoundException('Template not found');
    this.assertDocx(file);
    const { key, size } = await this.storage.saveFile(
      file.buffer,
      file.originalname,
      isGlobal ? 'global-templates' : String(template.advocateId),
      DOCX_MIME,
    );
    const placeholders = this.docx.listPlaceholders(file.buffer);
    const nextVersion = template.version + 1;
    const updated = await this.prisma.documentTemplate.update({
      where: { id },
      data: {
        storageKey: key,
        originalName: file.originalname,
        fileSize: size,
        mimeType: DOCX_MIME,
        version: nextVersion,
        placeholderCount: this.docx.countPlaceholders(file.buffer),
        placeholders: JSON.stringify(placeholders),
        previewText: null,
        updatedByUserId: userId,
      },
    });
    await this.prisma.templateVersion.create({
      data: {
        templateId: id,
        version: nextVersion,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        notes: notes || `Replaced with ${file.originalname}`,
        createdByUserId: userId,
      },
    });
    return this.serialize(updated, advocateId);
  }

  async versions(advocateId: string | null, id: string, allowAdmin = false) {
    await this.get(advocateId, id, allowAdmin);
    return this.prisma.templateVersion.findMany({
      where: { templateId: id },
      orderBy: { version: 'desc' },
    });
  }

  async restoreVersion(advocateId: string | null, userId: string, id: string, versionId: string, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    const isGlobal = template.scope === 'GLOBAL';
    if (isGlobal && !allowAdmin) throw new ForbiddenException('Only an administrator can restore this template');
    if (!isGlobal && template.advocateId !== advocateId) throw new NotFoundException('Template not found');
    const version = await this.prisma.templateVersion.findFirst({
      where: { id: versionId, templateId: id },
    });
    if (!version) throw new NotFoundException('Template version not found');
    const nextVersion = template.version + 1;
    const updated = await this.prisma.documentTemplate.update({
      where: { id },
      data: {
        storageKey: version.storageKey,
        fileSize: version.fileSize,
        mimeType: version.mimeType,
        version: nextVersion,
        updatedByUserId: userId,
      },
    });
    await this.prisma.templateVersion.create({
      data: {
        templateId: id,
        version: nextVersion,
        storageKey: version.storageKey,
        fileSize: version.fileSize,
        mimeType: version.mimeType,
        notes: `Restored from version ${version.version}`,
        createdByUserId: userId,
      },
    });
    return this.serialize(updated, advocateId);
  }

  async remove(advocateId: string | null, id: string, allowAdmin = false) {
    const template = await this.get(advocateId, id, allowAdmin);
    const isGlobal = template.scope === 'GLOBAL';
    if (isGlobal && !allowAdmin) throw new ForbiddenException('Only an administrator can delete this template');
    if (!isGlobal && template.advocateId !== advocateId) throw new NotFoundException('Template not found');
    await this.prisma.documentTemplate.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    return { success: true };
  }

  async createFromDocument(advocateId: string, userId: string, documentId: string, body: any) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, advocateId, deletedAt: null },
    });
    if (!doc) throw new NotFoundException('Document not found');
    if (!doc.mimeType.includes('word') && !doc.originalName.toLowerCase().endsWith('.docx')) {
      throw new BadRequestException('Only DOCX documents can be saved as templates');
    }
    const buffer = this.storage.getFileBuffer(doc.storageKey);
    const placeholders = this.docx.listPlaceholders(buffer);
    const { key, size } = await this.storage.saveFile(
      buffer,
      `${doc.name}.docx`,
      advocateId,
      DOCX_MIME,
    );
    const template = await this.prisma.documentTemplate.create({
      data: {
        advocateId,
        scope: 'PRIVATE',
        categoryId: body.categoryId || null,
        name: body.name || `${doc.name} Template`,
        category: body.category || doc.category || '',
        description: body.description || `Created from ${doc.name}`,
        originalName: `${doc.name}.docx`,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        placeholderCount: this.docx.countPlaceholders(buffer),
        placeholders: JSON.stringify(placeholders),
        isActive: true,
        assignedToAll: false,
        version: 1,
        createdByUserId: userId,
      },
    });
    await this.prisma.templateVersion.create({
      data: {
        templateId: template.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        mimeType: DOCX_MIME,
        notes: `Created from document ${doc.name}`,
        createdByUserId: userId,
      },
    });
    return this.serialize(template, advocateId);
  }

  async createCategory(body: any) {
    if (!body.name?.trim()) throw new BadRequestException('Category name is required');
    const exists = await this.prisma.templateCategory.findUnique({ where: { name: body.name.trim() } });
    if (exists) throw new BadRequestException('A category with this name already exists');
    const max = await this.prisma.templateCategory.aggregate({ _max: { sortOrder: true } });
    return this.prisma.templateCategory.create({
      data: {
        name: body.name.trim(),
        nameTA: body.nameTA || null,
        description: body.description || null,
        icon: body.icon || 'folder',
        color: body.color || '#C5A15B',
        sortOrder: (max._max.sortOrder || 0) + 1,
        isDefault: false,
        isActive: true,
      },
    });
  }

  async updateCategory(id: string, body: any) {
    return this.prisma.templateCategory.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.nameTA !== undefined ? { nameTA: body.nameTA } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.icon !== undefined ? { icon: body.icon } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: Number(body.sortOrder) } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive === true || body.isActive === 'true' } : {}),
      },
    });
  }

  async removeCategory(id: string) {
    const count = await this.prisma.documentTemplate.count({
      where: { categoryId: id, deletedAt: null },
    });
    if (count > 0) {
      throw new BadRequestException(
        'This category still has templates. Move or delete them before deactivating the category.',
      );
    }
    return this.prisma.templateCategory.update({ where: { id }, data: { isActive: false } });
  }

  /** Advocate personal templates are private in Phase 1; listing is disabled. */
  async setListed(_advocateId: string, _userId: string, _id: string, _listed: boolean) {
    throw new ForbiddenException(
      'Personal templates are private. They cannot be published to the marketplace or shared with other advocates.',
    );
  }

  /** Admin moderation decision for an advocate-submitted template. */
  async adminModerate(userId: string, id: string, body: { action: 'approve' | 'reject'; note?: string }) {
    const template = await this.prisma.documentTemplate.findFirst({
      where: { id, deletedAt: null },
    });
    if (!template) throw new NotFoundException('Template not found');
    if (!body?.action || !['approve', 'reject'].includes(body.action)) {
      throw new BadRequestException("action must be 'approve' or 'reject'");
    }
    if (template.scope === 'GLOBAL' && template.advocateId === null) {
      // Global (platform) templates are always live — moderation targets
      // advocate submissions only.
      throw new BadRequestException('Platform templates do not need moderation');
    }
    const approved = body.action === 'approve';
    const updated = await this.prisma.documentTemplate.update({
      where: { id },
      data: {
        moderationStatus: approved ? 'APPROVED' : 'REJECTED',
        moderationNote: body.note ? String(body.note).slice(0, 1000) : approved ? 'Approved by administrator' : 'Rejected by administrator',
        listed: approved ? true : false,
        updatedByUserId: userId,
      },
    });
    return this.serialize(updated, null);
  }

  // ─── Template reports (moderation) ───────────────────────────────────────

  async reportTemplate(advocateId: string, id: string, body: any) {
    const template = await this.get(advocateId, id);
    if (template.scope === 'PRIVATE' && template.advocateId === advocateId) {
      throw new BadRequestException('You cannot report your own template');
    }
    const reason = String(body?.reason || '').trim().slice(0, 120);
    if (!reason) throw new BadRequestException('Please choose a reason for the report');
    const existing = await this.prisma.templateReport.findFirst({
      where: { templateId: id, reporterAdvocateId: advocateId, status: 'OPEN' },
    });
    if (existing) throw new BadRequestException('You already have an open report for this template');
    return this.prisma.templateReport.create({
      data: {
        templateId: id,
        reporterAdvocateId: advocateId,
        reason,
        details: body?.details ? String(body.details).slice(0, 2000) : null,
      },
    });
  }

  async adminReports(status = 'OPEN') {
    const reports = await this.prisma.templateReport.findMany({
      where: status && status !== 'ALL' ? { status } : {},
      include: {
        template: { select: { id: true, name: true, scope: true, listed: true, isActive: true, advocateId: true } },
        reporter: { include: { user: { select: { email: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return reports.map((report) => ({
      id: report.id,
      template: report.template,
      reporter: {
        id: report.reporter?.id,
        name: report.reporter?.name,
        email: report.reporter?.user?.email,
      },
      reason: report.reason,
      details: report.details,
      status: report.status,
      resolutionNote: report.resolutionNote,
      resolvedAt: report.resolvedAt,
      createdAt: report.createdAt,
    }));
  }

  async adminResolveReport(userId: string, reportId: string, body: any) {
    const report = await this.prisma.templateReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');
    const action = String(body?.action || '').toLowerCase();
    if (!['resolve', 'dismiss'].includes(action)) {
      throw new BadRequestException("action must be 'resolve' or 'dismiss'");
    }
    const updated = await this.prisma.templateReport.update({
      where: { id: reportId },
      data: {
        status: action === 'resolve' ? 'RESOLVED' : 'DISMISSED',
        resolutionNote: body?.note ? String(body.note).slice(0, 1000) : null,
        resolvedByUserId: userId,
        resolvedAt: new Date(),
      },
    });
    // Resolving a report can also unpublish the offending template.
    if (action === 'resolve' && (body?.unpublish === true || body?.unpublish === 'true')) {
      await this.prisma.documentTemplate.update({
        where: { id: report.templateId },
        data: { isActive: false, listed: false, updatedByUserId: userId },
      });
    }
    return updated;
  }

  // ─── Admin marketplace analytics ─────────────────────────────────────────

  /**
   * Download, sales and revenue statistics for the admin dashboard.
   *
   * Revenue is platform-only: every captured payment is ADVOCATE DESK income
   * and no advocate payout/split is ever reported. Refunded payments reduce
   * the net revenue exactly once.
   */
  async adminStats() {
    const [templates, successfulPayments, refundedPayments, downloads, paidDocumentCount] = await Promise.all([
      this.prisma.documentTemplate.findMany({
        where: { deletedAt: null },
        select: {
          id: true, name: true, scope: true, listed: true, isActive: true,
          moderationStatus: true, pricingType: true, price: true, downloadCount: true,
          advocateId: true, createdAt: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.documentPayment.findMany({
        where: { status: 'SUCCESSFUL' },
        select: { id: true, amount: true, documentId: true, paidAt: true },
      }),
      this.prisma.documentPayment.findMany({
        where: { status: 'REFUNDED' },
        select: { id: true, amount: true, refundAmount: true, documentId: true, refundedAt: true },
      }),
      this.prisma.documentDownload.groupBy({
        by: ['documentId'],
        _count: { _all: true },
      }),
      this.prisma.documentPayment.count({ where: { status: 'SUCCESSFUL' } }),
    ]);

    const docs = await this.prisma.document.findMany({
      where: { originalTemplateId: { not: null }, deletedAt: null },
      select: { id: true, originalTemplateId: true, paymentStatus: true },
    });
    const documentToTemplate = new Map<string, string>();
    for (const doc of docs) {
      if (doc.originalTemplateId) documentToTemplate.set(doc.id, doc.originalTemplateId);
    }
    const downloadsByDoc = new Map(downloads.map((d) => [d.documentId, d._count._all]));

    const perTemplate = new Map<string, { sales: number; revenue: number; downloads: number }>();
    const statsFor = (templateId: string) => {
      let stat = perTemplate.get(templateId);
      if (!stat) {
        stat = { sales: 0, revenue: 0, downloads: 0 };
        perTemplate.set(templateId, stat);
      }
      return stat;
    };
    for (const doc of docs) {
      if (doc.originalTemplateId) {
        statsFor(doc.originalTemplateId).downloads += downloadsByDoc.get(doc.id) || 0;
      }
    }
    for (const payment of successfulPayments) {
      const templateId = documentToTemplate.get(payment.documentId);
      if (templateId) {
        const stat = statsFor(templateId);
        stat.sales += 1;
        stat.revenue += Number(payment.amount) || 0;
      }
    }
    // Refunds reduce template-wise revenue once (never double-subtracted).
    for (const payment of refundedPayments) {
      const templateId = documentToTemplate.get(payment.documentId);
      if (templateId) {
        const stat = statsFor(templateId);
        stat.revenue -= Number(payment.refundAmount ?? payment.amount) || 0;
      }
    }

    const grossRevenue = successfulPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const refundedRevenue = refundedPayments.reduce(
      (acc, p) => acc + (Number(p.refundAmount ?? p.amount) || 0),
      0,
    );
    const totalRevenue = grossRevenue - refundedRevenue;

    const topTemplates = templates
      .map((template) => {
        const stat = perTemplate.get(template.id) || { sales: 0, revenue: 0, downloads: 0 };
        return {
          id: template.id,
          name: template.name,
          authorType: template.scope === 'GLOBAL' && !template.advocateId ? 'admin' : 'advocate',
          pricingType: template.pricingType,
          price: template.price,
          listingStatus:
            template.scope === 'GLOBAL' && !template.advocateId
              ? template.isActive ? 'LISTED' : 'UNPUBLISHED'
              : template.listed
                ? template.moderationStatus === 'PENDING' ? 'IN_REVIEW'
                  : template.moderationStatus === 'REJECTED' ? 'REJECTED' : 'LISTED'
                : 'PRIVATE',
          downloadCount: template.downloadCount,
          ...stat,
        };
      })
      .sort((a, b) => b.revenue - a.revenue || b.downloads - a.downloads)
      .slice(0, 20);

    const activeTemplates = templates.filter((t) => t.isActive).length;

    return {
      // Flat keys consumed by the admin template & dashboard pages.
      totalTemplates: templates.length,
      activeTemplates,
      totalDownloads: downloads.reduce((acc, d) => acc + d._count._all, 0),
      revenue: totalRevenue,
      revenueLabel: `₹${(totalRevenue / 100).toFixed(2)}`,
      summary: {
        templates: templates.length,
        adminTemplates: templates.filter((t) => t.scope === 'GLOBAL' && !t.advocateId).length,
        advocateTemplates: templates.filter((t) => t.scope === 'PRIVATE' || t.advocateId).length,
        listedTemplates: templates.filter((t) => t.listed && t.isActive).length,
        pendingModeration: templates.filter((t) => t.moderationStatus === 'PENDING').length,
        paidTemplatesCount: paidDocumentCount,
        paidTransactions: successfulPayments.length,
        totalRevenue,
        totalRevenueLabel: `₹${(totalRevenue / 100).toFixed(2)}`,
        grossRevenue,
        grossRevenueLabel: `₹${(grossRevenue / 100).toFixed(2)}`,
        refundedRevenue,
        refundedRevenueLabel: `₹${(refundedRevenue / 100).toFixed(2)}`,
        totalDownloads: downloads.reduce((acc, d) => acc + d._count._all, 0),
        currency: 'INR',
      },
      topTemplates,
    };
  }

  /** Recent download log with template/document context (admin). */
  async adminDownloads() {
    const downloads = await this.prisma.documentDownload.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        document: { select: { id: true, name: true, originalTemplateId: true, advocateId: true } },
        advocate: { include: { user: { select: { email: true } } } },
        payment: { select: { id: true, orderId: true, paymentId: true, amount: true, status: true } },
      },
    });
    const templateIds = downloads
      .map((d) => d.document?.originalTemplateId)
      .filter(Boolean) as string[];
    const templates = templateIds.length
      ? await this.prisma.documentTemplate.findMany({
          where: { id: { in: templateIds } },
          select: { id: true, name: true },
        })
      : [];
    return downloads.map((download) => ({
      id: download.id,
      documentId: download.documentId,
      documentName: download.document?.name,
      templateId: download.document?.originalTemplateId || null,
      templateName:
        templates.find((t) => t.id === download.document?.originalTemplateId)?.name || null,
      advocate: {
        id: download.advocate?.id,
        name: download.advocate?.name,
        email: download.advocate?.user?.email,
      },
      format: download.format,
      payment: download.payment,
      createdAt: download.createdAt,
    }));
  }

  serialize(template: any, advocateId: string | null) {
    const isPlatformTemplate = template.scope === 'GLOBAL' && !template.advocateId;
    const priced = isPlatformTemplate && template.pricingType === 'PAID' && Number(template.price) > 0;
    const authorPrice = priced ? Number(template.price) : null;
    // Advocate-owned templates are free to upload; the platform charges the
    // admin-configured service fee for the editing/download workflow. The
    // entire fee is platform revenue (no payouts).
    const platformFee = isPlatformTemplate ? null : this.advocateTemplateFee;
    const effectiveCharge = isPlatformTemplate ? authorPrice : platformFee;
    const label = (value: number | null) =>
      value !== null ? `₹${(value / 100).toFixed(2)}` : null;
    // Prisma includes the owning profile as `advocate`; accept `uploader` too so
    // this helper stays safe for callers that alias the relation.
    const owner = template.advocate || template.uploader || null;
    const uploader = owner
      ? { id: owner.id, name: owner.name || null, email: owner.user?.email || null }
      : { id: null, name: null, email: null };
    return {
      ...template,
      // Both display names are always returned so the UI can render the
      // English and Tamil names together and search results stay bilingual.
      name: template.name,
      nameTA: template.nameTA || null,
      displayName: template.nameTA ? `${template.name} · ${template.nameTA}` : template.name,
      placeholders: this.safeJson(template.placeholders, []),
      isOwner: !!advocateId && template.advocateId === advocateId,
      isGlobal: template.scope === 'GLOBAL',
      authorType: isPlatformTemplate ? 'admin' : 'advocate',
      // Marketplace display helpers. These are derived from existing columns so
      // no schema change or duplicate record is needed.
      ownership: isPlatformTemplate ? 'ADMIN' : 'PERSONAL',
      ownerLabel: isPlatformTemplate ? 'Admin Template' : 'My Template',
      language: template.nameTA ? 'Tamil / English' : 'English',
      uploadedAt: template.createdAt,
      availability: template.isActive === false ? 'ARCHIVED' : 'AVAILABLE',
      uploader,
      // Admin templates may be explicitly priced; advocate templates are free
      // to upload but still cost the platform service fee to download.
      pricingType: priced ? 'PAID' : 'FREE',
      authorPrice,
      platformFee,
      platformFeeLabel: label(platformFee),
      effectivePrice: effectiveCharge,
      priceLabel: label(effectiveCharge),
      effectivePriceLabel: label(effectiveCharge),
      uploadIsFree: !isPlatformTemplate,
      pricingNote: isPlatformTemplate
        ? priced
          ? 'Platform template price set by the administrator.'
          : 'Free template; the platform default fee applies at download.'
        : 'Uploading templates is free. The admin-configured platform service fee applies at download.',
      listingStatus:
        template.scope === 'GLOBAL' && !template.advocateId
          ? template.isActive
            ? 'LISTED'
            : 'UNPUBLISHED'
          : template.listed
            ? template.moderationStatus === 'PENDING'
              ? 'IN_REVIEW'
              : template.moderationStatus === 'REJECTED'
                ? 'REJECTED'
                : 'LISTED'
            : 'PRIVATE',
      downloadUrl: `/api/v1/document-templates/${template.id}/download`,
    };
  }

  private safeJson(value: string, fallback: any) {
    try {
      return JSON.parse(value || '');
    } catch {
      return fallback;
    }
  }

  private optionalText(value: any, maxLength: number): string | null {
    if (value === undefined || value === null) return null;
    const text = String(value).trim();
    if (!text) return null;
    return text.slice(0, maxLength);
  }

  private optionalName(value: any, maxLength: number): string | null {
    return this.optionalText(value, maxLength);
  }

  private assertDocx(file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Please choose a template file');
    const name = (file.originalname || '').toLowerCase();
    if (name.endsWith('.docx') || name.endsWith('.dotx')) {
      // Validate the real ZIP/OOXML signature, not just the filename.
      if (!this.docx.isValidDocx(file.buffer)) {
        throw new BadRequestException('The uploaded file is not a valid DOCX document');
      }
      return;
    }
    if (name.endsWith('.doc')) {
      throw new BadRequestException(
        'Legacy .doc files are not safely editable in the browser. Open the file in Microsoft Word and use Save As → Word Document (.docx).',
      );
    }
    throw new BadRequestException('Templates must be uploaded as DOCX files');
  }
}
