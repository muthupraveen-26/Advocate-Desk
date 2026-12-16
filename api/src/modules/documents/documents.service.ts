import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { TemplatesService } from './templates.service';
import { DocumentPaymentsService } from './document-payments.service';
import { DOCX_MIME, DocxEngineService } from './docx-engine.service';
import * as path from 'path';

const MAX_NAME = 180;

function safeFileName(value: string) {
  return String(value || 'document')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 160) || 'document';
}

function typeFromCategory(category: string): string {
  const value = String(category || '').toLowerCase();
  if (value.includes('affidavit')) return 'AFFIDAVIT';
  if (value.includes('notice')) return 'NOTICE';
  if (value.includes('memo')) return 'MEMO';
  if (
    value.includes('petition') ||
    value.includes('appeal') ||
    value.includes('application') ||
    value.includes('statement')
  ) {
    return 'PETITION';
  }
  return 'OTHER';
}

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private templates: TemplatesService,
    private payments: DocumentPaymentsService,
    private docx: DocxEngineService,
  ) {}

  // ─── Upload / legacy text documents ───────────────────────────────────────

  async uploadDocument(advocateId: string, file: Express.Multer.File, body: any) {
    this.assertUploadableDocx(file);
    const originalName = file.originalname || 'document.docx';
    // Always store accepted uploads with a normalised .docx name and the
    // canonical DOCX MIME type; the browser-supplied MIME type is never trusted.
    const storageName = `${path.parse(originalName).name || 'document'}.docx`;
    const { key, size } = await this.storage.saveFile(
      file.buffer,
      storageName,
      advocateId,
      DOCX_MIME,
    );

    const doc = await this.prisma.document.create({
      data: {
        advocateId,
        caseId: body.caseId || null,
        name: (body.name || originalName).slice(0, MAX_NAME),
        originalName: storageName,
        type: body.type || 'OTHER',
        category: body.category || typeFromCategory(body.type || ''),
        mimeType: DOCX_MIME,
        fileSize: size,
        storageKey: key,
        previewText: await this.previewTextFor(file.buffer, DOCX_MIME),
        wordCount: 0,
        status: 'DRAFT',
        paymentStatus: 'PAID',
        isTemplate: body.isTemplate === 'true',
        templateId: body.templateId || null,
        currentVersion: 1,
      },
    });

    await this.prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        notes: 'Initial upload',
      },
    });

    return this.serialize(doc);
  }

  async createFromContent(advocateId: string, dto: any) {
    const content: string = dto.content || '';
    const name: string = (dto.name || 'Untitled Document').slice(0, MAX_NAME);
    const originalName = `${safeFileName(name)}.txt`;
    const { key, size } = await this.storage.saveFile(
      Buffer.from(content, 'utf8'),
      originalName,
      advocateId,
      'text/plain',
    );

    const doc = await this.prisma.document.create({
      data: {
        advocateId,
        caseId: dto.caseId || null,
        name,
        originalName,
        type: dto.type || 'OTHER',
        category: dto.category || '',
        mimeType: 'text/plain',
        fileSize: size,
        storageKey: key,
        editorContent: content,
        previewText: content.slice(0, 20000),
        wordCount: this.docx.wordCount(content),
        status: 'DRAFT',
        paymentStatus: 'PAID',
        templateId: dto.templateId || null,
        currentVersion: 1,
      },
    });

    await this.prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        notes: 'Created',
      },
    });

    return this.serialize(doc);
  }

  // ─── Template generation ──────────────────────────────────────────────────

  async generateFromTemplate(advocateId: string, userId: string, dto: any) {
    const templateId = dto?.templateId;
    if (!templateId) throw new BadRequestException('Choose a template first');

    const template = await this.templates.get(advocateId, templateId, false);
    if (!template.mimeType?.includes('word') && !(template.originalName || '').toLowerCase().endsWith('.docx')) {
      throw new BadRequestException('Only DOCX templates can be generated');
    }

    const source = this.storage.getFileBuffer(template.storageKey);
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(dto.values || {})) {
      if (!/^[A-Za-z0-9_]+$/.test(key)) continue;
      values[key] = value == null ? '' : String(value);
    }

    // No form values → the template is copied verbatim. The document keeps the
    // admin/advocate template's exact content, styles and formatting; any edit
    // the advocate wants (removing or adding text) happens in the Word editor
    // afterwards. docxtemplater is only run when values were actually provided.
    const hasValues = Object.keys(values).length > 0;
    const rendered: Buffer = hasValues ? this.docx.render(source, values) : source;
    const text = await this.docx.extractText(rendered);
    const name = (dto.name || template.name || 'Generated Document').slice(0, MAX_NAME);
    const fileName = `${safeFileName(name)}.docx`;
    const { key, size } = await this.storage.saveFile(
      rendered,
      fileName,
      advocateId,
      DOCX_MIME,
    );

    const category = template.category || '';
    const doc = await this.prisma.document.create({
      data: {
        advocateId,
        caseId: dto.caseId || null,
        name,
        originalName: fileName,
        type: dto.type || typeFromCategory(category),
        category,
        mimeType: DOCX_MIME,
        fileSize: size,
        storageKey: key,
        previewText: text.slice(0, 20000),
        wordCount: this.docx.wordCount(text),
        status: 'DRAFT',
        paymentStatus: 'UNPAID',
        isGenerated: true,
        generatedFrom: template.id,
        originalTemplateId: template.id,
        generatedValues: JSON.stringify(values).slice(0, 100000),
        currentVersion: 1,
        lastSavedAt: new Date(),
        templateId: template.id,
      },
    });

    await this.prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        version: 1,
        storageKey: key,
        fileSize: size,
        notes: `Generated from template “${template.name}”`,
      },
    });

    await this.audit(userId, 'DOCUMENT_GENERATED', 'Document', doc.id, {
      templateId: template.id,
      templateName: template.name,
      caseId: dto.caseId || null,
    });

    return this.findOne(advocateId, doc.id);
  }

  // ─── Reads ────────────────────────────────────────────────────────────────

  async findAll(advocateId: string, params: any = {}) {
    const { caseId, type, category, search, status, paymentStatus, page = 1, limit = 30 } = params;
    const where: any = { advocateId, deletedAt: null };
    if (caseId) where.caseId = caseId;
    if (type) where.type = type;
    if (category) where.category = category;
    if (status) where.status = status;
    if (paymentStatus) where.paymentStatus = paymentStatus;
    if (search) where.name = { contains: search };

    const take = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const pageNumber = Math.max(Number(page) || 1, 1);
    const [data, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (pageNumber - 1) * take,
        take,
      }),
      this.prisma.document.count({ where }),
    ]);

    return {
      data: data.map((doc) => this.serialize(doc)),
      meta: { total, page: pageNumber, totalPages: Math.ceil(total / take) },
    };
  }

  async getTemplates(advocateId: string) {
    const templates = await this.prisma.documentTemplate.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [{ advocateId }, { scope: 'GLOBAL', assignedToAll: true }],
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return templates.map((template) => this.templates.serialize(template, advocateId));
  }

  async getTemplateDownloadBuffer(advocateId: string, id: string) {
    return this.templates.download(advocateId, id);
  }

  async findOne(advocateId: string, id: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id, advocateId, deletedAt: null },
      include: {
        versions: { orderBy: { version: 'desc' } },
        template: {
          select: { id: true, name: true, category: true, scope: true, version: true },
        },
        payments: { orderBy: { createdAt: 'desc' }, take: 5 },
        revisions: {
          orderBy: { revisionNo: 'desc' },
          take: 10,
          select: { id: true, revisionNo: true, versionId: true, notes: true, fileSize: true, savedAt: true },
        },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    return {
      ...this.serialize(doc),
      versions: doc.versions,
      template: doc.template,
      // The immutable master template the document was generated from; the
      // template file itself is never rewritten by any editor save.
      originalTemplateId: doc.originalTemplateId || doc.template?.id || null,
      recentPayments: doc.payments.map((payment) => ({
        id: payment.id,
        orderId: payment.orderId,
        paymentId: payment.paymentId,
        status: payment.status,
        amount: payment.amount,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
      })),
      revisions: doc.revisions,
    };
  }

  async getFileBuffer(advocateId: string, id: string) {
    const doc = await this.verify(advocateId, id);
    const isDocx = this.isDocx(doc);
    if (!isDocx) {
      throw new BadRequestException(
        'This document is not a DOCX file and cannot be opened in the Word editor. Upload or generate a DOCX document.',
      );
    }
    const buffer = this.storage.getFileBuffer(doc.storageKey);
    // Defence in depth for files stored before upload validation existed (or
    // tampered with on disk): never hand malformed bytes to the Word editor.
    if (!this.docx.isValidDocx(buffer)) {
      throw new BadRequestException(
        'This document file is damaged or is not a valid DOCX document, so it cannot be opened in the Word editor.',
      );
    }
    return {
      buffer,
      name: doc.originalName || `${safeFileName(doc.name)}.docx`,
      mime: DOCX_MIME,
      document: doc,
    };
  }

  async preview(advocateId: string, id: string) {
    const doc = await this.verify(advocateId, id);
    let html = '';
    let text = doc.previewText || doc.editorContent || '';
    if (this.isDocx(doc)) {
      const buffer = this.storage.getFileBuffer(doc.storageKey);
      html = await this.docx.toHtml(buffer);
      const raw = await this.docx.extractText(buffer);
      text = raw;
      if (raw !== doc.previewText) {
        await this.prisma.document.update({
          where: { id },
          data: {
            previewText: raw.slice(0, 20000),
            wordCount: this.docx.wordCount(raw),
          },
        });
      }
    } else {
      html = `<pre style="white-space:pre-wrap">${escapeHtml(text)}</pre>`;
    }

    return {
      id: doc.id,
      name: doc.name,
      category: doc.category,
      status: doc.status,
      paymentStatus: doc.paymentStatus,
      isGenerated: doc.isGenerated,
      downloadUnlocked: !doc.isGenerated || doc.paymentStatus === 'PAID',
      wordCount: this.docx.wordCount(text),
      html,
      text,
      updatedAt: doc.updatedAt,
    };
  }

  async saveEditorContent(advocateId: string, id: string, content: any) {
    const doc = await this.verify(advocateId, id);
    if (this.isDocx(doc)) {
      throw new BadRequestException(
        'DOCX documents must be saved as a file so their original formatting is preserved.',
      );
    }
    const text = String(content || '');
    const updated = await this.prisma.document.update({
      where: { id },
      data: {
        editorContent: text,
        previewText: text.slice(0, 20000),
        wordCount: this.docx.wordCount(text),
        lastSavedAt: new Date(),
      },
    });
    return this.serialize(updated);
  }

  // ─── Save edited DOCX + versions ──────────────────────────────────────────

  async saveDocx(
    advocateId: string,
    userId: string,
    id: string,
    file: Express.Multer.File,
    body: any = {},
  ) {
    const doc = await this.verify(advocateId, id);
    await this.assertValidDocxUpload(file);

    const name = (body.name || doc.name || 'document').slice(0, MAX_NAME);
    const fileName = `${safeFileName(name)}.docx`;
    const nextVersion = (doc.currentVersion || 1) + 1;

    await this.persistDocxEdit({
      advocateId,
      documentId: id,
      buffer: file.buffer,
      name,
      fileName,
      version: nextVersion,
      versionNotes: body.notes || 'Saved from editor',
      status: body.status || doc.status || 'DRAFT',
    });

    await this.audit(userId, 'DOCUMENT_SAVED', 'Document', id, {
      version: nextVersion,
      name,
      fileSize: file.buffer.length,
    });

    return this.findOne(advocateId, id);
  }

  /**
   * A committed post-payment revision. Every explicit Save after a successful
   * ₹10 payment consumes one of the two free revisions granted by that
   * payment, and every charge is enforced server-side — never by the client.
   *
   * Typing, autosave and previews do NOT call this; pre-payment documents use
   * the free saveDocx/PATCH route instead.
   */
  async reviseDocx(
    advocateId: string,
    userId: string,
    id: string,
    file: Express.Multer.File,
    body: any = {},
    meta: { ip?: string; userAgent?: string } = {},
  ) {
    const doc = await this.verify(advocateId, id);
    if (!doc.isGenerated) {
      throw new BadRequestException(
        'Revisions are only counted for documents generated from a template. This document saves without a payment.',
      );
    }

    // ── Entitlement gate (server-side source of truth) ──
    if (doc.paymentStatus !== 'PAID') {
      const amount = await this.payments.priceForDocument(id);
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          message: `Pay ${this.payments.amountLabel(amount)} to unlock this document before saving revisions.`,
          code: 'PAYMENT_REQUIRED',
          paymentRequired: true,
          amount,
          amountLabel: this.payments.amountLabel(amount),
          newPaymentRequired: true,
          documentId: id,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const limit = Number(doc.revisionLimit) || 0;
    const used = Number(doc.revisionsUsed) || 0;
    const expiresAt = doc.revisionExpiresAt ? new Date(doc.revisionExpiresAt) : null;
    const expired = Boolean(expiresAt && expiresAt.getTime() <= Date.now());
    const remaining = Math.max(0, limit - used);
    const renewAmount = await this.payments.priceForDocument(id);
    const renewLabel = this.payments.amountLabel(renewAmount);

    if (expired) {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          message:
            `The 12-hour revision window for your payment has expired. Pay ${renewLabel} again to unlock two more revisions.`,
          code: 'REVISION_EXPIRED',
          newPaymentRequired: true,
          amount: renewAmount,
          amountLabel: renewLabel,
          documentId: id,
          revision: { limit, used, remaining: 0, expiresAt: doc.revisionExpiresAt, status: 'EXPIRED' },
        },
        HttpStatus.FORBIDDEN,
      );
    }

    if (remaining <= 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          message:
            `You have used both free revisions included with your payment. Pay ${renewLabel} again to unlock two more revisions.`,
          code: 'REVISION_LIMIT_REACHED',
          newPaymentRequired: true,
          amount: renewAmount,
          amountLabel: renewLabel,
          documentId: id,
          revision: { limit, used, remaining: 0, expiresAt: doc.revisionExpiresAt, status: 'EXHAUSTED' },
        },
        HttpStatus.FORBIDDEN,
      );
    }

    await this.assertValidDocxUpload(file);

    const name = (body.name || doc.name || 'document').slice(0, MAX_NAME);
    const fileName = `${safeFileName(name)}.docx`;
    const nextVersion = (doc.currentVersion || 1) + 1;
    const revisionNo = used + 1;

    await this.persistDocxEdit({
      advocateId,
      documentId: id,
      buffer: file.buffer,
      name,
      fileName,
      version: nextVersion,
      versionNotes: body.notes || `Revision ${revisionNo} of ${limit}`,
      status: doc.status || 'DRAFT',
      revisionNo,
      paymentId: doc.paymentId,
      ipAddress: meta.ip || null,
      userAgent: meta.userAgent || null,
    });

    await this.audit(userId, 'DOCUMENT_REVISION_COMMITTED', 'Document', id, {
      revisionNo,
      revisionLimit: limit,
      revisionsRemaining: remaining - 1,
      version: nextVersion,
      fileSize: file.buffer.length,
    });

    return this.findOne(advocateId, id);
  }

  /**
   * Server-side allowlist for document uploads. Only genuine DOCX packages are
   * accepted: the extension must be .docx, the declared MIME type (if the
   * browser sent one) must be DOCX or a generic binary/zip type, and the bytes
   * themselves must be a ZIP/OOXML package containing word/document.xml.
   * Executables, PDFs, plain text and malformed DOCX files are rejected before
   * anything is written to storage or the database.
   */
  private assertUploadableDocx(file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Please choose a file');
    const original = (file.originalname || '').toLowerCase().trim();
    if (!original.endsWith('.docx')) {
      if (original.endsWith('.doc')) {
        throw new BadRequestException(
          'Legacy .doc files are not supported. Open the file in Microsoft Word and save it as a Word Document (.docx).',
        );
      }
      throw new BadRequestException(
        'Only DOCX documents (.docx) can be uploaded. This file type is not supported.',
      );
    }

    const suppliedMime = String(file.mimetype || '')
      .toLowerCase()
      .split(';')[0]
      .trim();
    const allowedMimes = new Set([
      '',
      'application/octet-stream',
      DOCX_MIME,
      'application/zip',
      'application/x-zip-compressed',
    ]);
    if (!allowedMimes.has(suppliedMime)) {
      throw new BadRequestException(
        'The uploaded file type is not a supported DOCX document. Please upload a Microsoft Word (.docx) file.',
      );
    }

    const buffer = file.buffer;
    const looksLikeZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08);
    if (!looksLikeZip || !this.docx.isValidDocx(buffer)) {
      throw new BadRequestException(
        'The uploaded file is not a valid DOCX document. The file may be damaged or renamed; open it in Microsoft Word, save it as a .docx file and try again.',
      );
    }
  }

  private async assertValidDocxUpload(file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('No DOCX file was supplied');
    const original = (file.originalname || '').toLowerCase();
    if (!original.endsWith('.docx') && file.mimetype !== DOCX_MIME) {
      throw new BadRequestException('Edits must be saved as a DOCX file');
    }
    if (!this.docx.isValidDocx(file.buffer)) {
      throw new BadRequestException('The uploaded file is not a valid DOCX document');
    }
  }

  /** Writes an edited DOCX: storage file, document update, version row, and
   *  optionally a committed DocumentRevision row with the entitlement counter. */
  private async persistDocxEdit(input: {
    advocateId: string;
    documentId: string;
    buffer: Buffer;
    name: string;
    fileName: string;
    version: number;
    versionNotes: string;
    status?: string;
    revisionNo?: number;
    paymentId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    const { buffer, documentId, advocateId, name, fileName, version, versionNotes } = input;
    const { key, size } = await this.storage.saveFile(
      buffer,
      fileName,
      advocateId,
      DOCX_MIME,
    );

    let text = '';
    try {
      text = await this.docx.extractText(buffer);
    } catch {
      text = '';
    }

    const data: any = {
      name,
      originalName: fileName,
      mimeType: DOCX_MIME,
      storageKey: key,
      fileSize: size,
      previewText: text.slice(0, 20000),
      wordCount: this.docx.wordCount(text),
      editorContent: null,
      pdfStorageKey: null,
      currentVersion: version,
      lastSavedAt: new Date(),
    };
    if (input.status) data.status = input.status;

    await this.prisma.$transaction(async (tx: any) => {
      await tx.document.update({ where: { id: documentId }, data });

      const createdVersion = await tx.documentVersion.create({
        data: {
          documentId,
          version,
          storageKey: key,
          fileSize: size,
          notes: versionNotes,
        },
      });

      if (input.revisionNo) {
        // Only a committed revision consumes the payment's entitlement.
        // Numbering is monotonic per document (never restarted by a new
        // payment) so the audit trail never collides on the unique key.
        const lastRevision = await tx.documentRevision.findFirst({
          where: { documentId },
          orderBy: { revisionNo: 'desc' },
          select: { revisionNo: true },
        });
        await tx.documentRevision.create({
          data: {
            documentId,
            advocateId,
            paymentId: input.paymentId || null,
            revisionNo: (lastRevision?.revisionNo || 0) + 1,
            versionId: createdVersion.id,
            storageKey: key,
            fileSize: size,
            notes: versionNotes,
            ipAddress: input.ipAddress?.slice(0, 100) || null,
            userAgent: input.userAgent?.slice(0, 500) || null,
          },
        });
        await tx.document.update({
          where: { id: documentId },
          data: { revisionsUsed: { increment: 1 } },
        });
      }
    });
  }

  async versions(advocateId: string, id: string) {
    await this.verify(advocateId, id);
    return this.prisma.documentVersion.findMany({
      where: { documentId: id },
      orderBy: { version: 'desc' },
    });
  }

  async restoreVersion(advocateId: string, userId: string, id: string, versionId: string) {
    const doc = await this.verify(advocateId, id);
    const version = await this.prisma.documentVersion.findFirst({
      where: { id: versionId, documentId: id },
    });
    if (!version) throw new NotFoundException('Version not found');
    if (!(await this.storage.fileExists(version.storageKey))) {
      throw new NotFoundException('The stored file for this version is unavailable');
    }

    const buffer = this.storage.getFileBuffer(version.storageKey);
    const validDocx = this.docx.isValidDocx(buffer);
    let text = '';
    if (validDocx) {
      text = await this.docx.extractText(buffer);
    }

    const nextVersion = (doc.currentVersion || 1) + 1;
    const updated = await this.prisma.document.update({
      where: { id },
      data: {
        storageKey: version.storageKey,
        fileSize: version.fileSize,
        mimeType: validDocx ? DOCX_MIME : doc.mimeType,
        previewText: text.slice(0, 20000),
        wordCount: this.docx.wordCount(text),
        pdfStorageKey: null,
        currentVersion: nextVersion,
        lastSavedAt: new Date(),
      },
    });

    await this.prisma.documentVersion.create({
      data: {
        documentId: id,
        version: nextVersion,
        storageKey: version.storageKey,
        fileSize: version.fileSize,
        notes: `Restored from version ${version.version}`,
      },
    });

    await this.audit(userId, 'DOCUMENT_VERSION_RESTORED', 'Document', id, {
      fromVersion: version.version,
      newVersion: nextVersion,
    });

    return this.findOne(advocateId, id);
  }

  async versionDownload(advocateId: string, id: string, versionId: string) {
    await this.verify(advocateId, id);
    const version = await this.prisma.documentVersion.findFirst({
      where: { id: versionId, documentId: id },
    });
    if (!version) throw new NotFoundException('Version not found');
    return {
      buffer: this.storage.getFileBuffer(version.storageKey),
      name: `${safeFileName(id)}-v${version.version}.docx`,
      mime: DOCX_MIME,
    };
  }

  // ─── Paid downloads ───────────────────────────────────────────────────────

  async download(
    advocateId: string,
    userId: string,
    id: string,
    format: 'docx' | 'pdf',
    meta: { ip?: string; userAgent?: string } = {},
  ) {
    const doc = await this.verify(advocateId, id);
    await this.assertDownloadUnlocked(doc);

    let buffer: Buffer;
    let mime: string;
    let name: string;

    if (format === 'pdf') {
      buffer = await this.getPdfBuffer(doc);
      mime = 'application/pdf';
      name = `${safeFileName(doc.name)}.pdf`;
    } else {
      buffer = this.storage.getFileBuffer(doc.storageKey);
      mime = doc.mimeType || 'application/octet-stream';
      name = doc.originalName || `${safeFileName(doc.name)}.docx`;
    }

    const paidPayment = await this.prisma.documentPayment.findFirst({
      where: { documentId: id, status: 'SUCCESSFUL' },
      orderBy: { paidAt: 'desc' },
      select: { id: true },
    });

    await this.prisma.documentDownload.create({
      data: {
        documentId: id,
        paymentId: paidPayment?.id || null,
        advocateId,
        format,
        ipAddress: meta.ip?.slice(0, 100) || null,
        userAgent: meta.userAgent?.slice(0, 500) || null,
      },
    });

    await this.audit(userId, 'DOCUMENT_DOWNLOADED', 'Document', id, {
      format,
      paymentId: paidPayment?.id || null,
    });

    // Payment-scoped audit trail for downloads (Phase 2 requirement). This is
    // append-only and independent of the general admin audit log.
    await this.payments.auditPaymentEvent({
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'Document',
      entityId: id,
      paymentId: paidPayment?.id || null,
      actorUserId: userId,
      actorRole: 'ADVOCATE',
      actorAdvocateId: advocateId,
      metadata: { format, documentId: id },
      ipAddress: meta.ip || null,
      userAgent: meta.userAgent || null,
    });

    return { buffer, name, mime };
  }

  private async assertDownloadUnlocked(doc: any) {
    if (!doc.isGenerated) return;
    if (doc.paymentStatus === 'REFUNDED') {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          message: 'This purchase was refunded, so the download is no longer available.',
          paymentRequired: true,
          refunded: true,
          documentId: doc.id,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    if (doc.paymentStatus === 'PAID') {
      // The document flag alone is not enough: require a real captured
      // DocumentPayment record. This prevents a stale/incorrect document
      // status (or a partial write) from unlocking a download without a
      // verified payment.
      const paidPayment = await this.prisma.documentPayment.findFirst({
        where: { documentId: doc.id, status: 'SUCCESSFUL' },
        orderBy: { paidAt: 'desc' },
        select: { id: true, paidAt: true, amount: true, refundedTotal: true },
      });
      if (!paidPayment || Number(paidPayment.refundedTotal || 0) >= Number(paidPayment.amount || 0)) {
        throw new HttpException(
          {
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            message:
              'No verified, unrefunded payment was found for this document. Complete the payment to unlock the download.',
            paymentRequired: true,
            documentId: doc.id,
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      // Admin-configurable re-download policy. 0 = lifetime access (default).
      const settings = await this.payments.settings();
      const accessDays = Number(settings?.purchaseAccessDays) || 0;
      const paidAt = paidPayment.paidAt || doc.paidAt;
      if (accessDays > 0 && paidAt) {
        const expiresAt = new Date(paidAt).getTime() + accessDays * 24 * 60 * 60 * 1000;
        if (Date.now() > expiresAt) {
          throw new HttpException(
            {
              statusCode: HttpStatus.PAYMENT_REQUIRED,
              message:
                `Your download access for this document expired after ${accessDays} day(s) under the platform purchase policy. Complete a new payment to download it again.`,
              paymentRequired: true,
              accessExpired: true,
              documentId: doc.id,
            },
            HttpStatus.PAYMENT_REQUIRED,
          );
        }
      }
      return;
    }
    const amount = await this.payments.priceForDocument(doc.id);
    const amountLabel = this.payments.amountLabel(amount);
    throw new HttpException(
      {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        message:
          `This generated document is locked. Pay ${amountLabel} once to unlock both the DOCX and PDF downloads for this document.`,
        paymentRequired: true,
        amount,
        amountLabel,
        documentId: doc.id,
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }

  private async getPdfBuffer(doc: any): Promise<Buffer> {
    if (doc.pdfStorageKey) {
      try {
        if (await this.storage.fileExists(doc.pdfStorageKey)) {
          return this.storage.getFileBuffer(doc.pdfStorageKey);
        }
      } catch {
        // fall through and regenerate
      }
    }
    if (!this.isDocx(doc)) {
      throw new BadRequestException('PDF conversion is supported for DOCX documents');
    }
    const source = this.storage.getFileBuffer(doc.storageKey);
    const pdf = await this.docx.convertToPdf(source, safeFileName(doc.name));
    const { key } = await this.storage.saveFile(
      pdf,
      `${safeFileName(doc.name)}.pdf`,
      doc.advocateId,
      'application/pdf',
    );
    await this.prisma.document.update({
      where: { id: doc.id },
      data: { pdfStorageKey: key },
    });
    return pdf;
  }

  // ─── Update / delete ──────────────────────────────────────────────────────

  async update(advocateId: string, id: string, dto: any) {
    const doc = await this.verify(advocateId, id);
    const data: any = {};
    if (dto.name !== undefined) {
      const name = String(dto.name || '').trim().slice(0, MAX_NAME);
      if (!name) throw new BadRequestException('Document name cannot be empty');
      data.name = name;
    }
    if (dto.caseId !== undefined) data.caseId = dto.caseId || null;
    if (dto.category !== undefined) data.category = String(dto.category || '').slice(0, 100);
    if (dto.type !== undefined) data.type = String(dto.type || 'OTHER').slice(0, 40);
    if (dto.status !== undefined) {
      const status = String(dto.status || '').toUpperCase();
      if (!['DRAFT', 'FINAL', 'ARCHIVED'].includes(status)) {
        throw new BadRequestException('Status must be DRAFT, FINAL or ARCHIVED');
      }
      data.status = status;
    }
    const updated = await this.prisma.document.update({ where: { id }, data });
    return this.serialize(updated);
  }

  async remove(advocateId: string, id: string) {
    const document = await this.verify(advocateId, id);
    // Soft delete only the advocate's working copy. The original template,
    // payment records and download history are preserved for audit/revenue.
    await this.prisma.auditLog.create({
      data: {
        userId: (await this.prisma.advocateProfile.findUnique({ where: { id: advocateId }, select: { userId: true } }))?.userId || advocateId,
        action: 'DOCUMENT_DELETED',
        entity: 'Document',
        entityId: id,
        newValues: JSON.stringify({ name: document.name, advocateId }),
      },
    }).catch(() => undefined);
    return this.prisma.document.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED' },
    });
  }

  // ─── Document settings ────────────────────────────────────────────────────

  async getSettings(advocateId: string) {
    const settings = await this.prisma.documentSettings.findUnique({
      where: { advocateId },
    });
    return (
      settings || {
        advocateId,
        defaultFontFamily: 'Times New Roman',
        defaultFontSize: 12,
        defaultPageSize: 'A4',
        defaultOrientation: 'portrait',
        autoSaveSeconds: 30,
      }
    );
  }

  async saveSettings(advocateId: string, body: any) {
    const data = {
      defaultFontFamily: String(body.defaultFontFamily || 'Times New Roman').slice(0, 80),
      defaultFontSize: Math.min(Math.max(Number(body.defaultFontSize) || 12, 6), 72),
      defaultPageSize: ['A4', 'A5', 'LETTER', 'LEGAL'].includes(String(body.defaultPageSize || '').toUpperCase())
        ? String(body.defaultPageSize).toUpperCase()
        : 'A4',
      defaultOrientation: body.defaultOrientation === 'landscape' ? 'landscape' : 'portrait',
      autoSaveSeconds: Math.min(Math.max(Number(body.autoSaveSeconds) || 30, 5), 300),
    };
    return this.prisma.documentSettings.upsert({
      where: { advocateId },
      update: data,
      create: { advocateId, ...data },
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private serialize(doc: any) {
    const limit = Number(doc.revisionLimit) || 0;
    const used = Number(doc.revisionsUsed) || 0;
    const expiresAt = doc.revisionExpiresAt ? new Date(doc.revisionExpiresAt) : null;
    const expired = Boolean(doc.paymentStatus === 'PAID' && expiresAt && expiresAt.getTime() <= Date.now());
    const remaining = Math.max(0, limit - used);
    const revisionStatus = doc.paymentStatus !== 'PAID'
      ? 'NONE'
      : expired
        ? 'EXPIRED'
        : remaining <= 0
          ? 'EXHAUSTED'
          : 'ACTIVE';
    return {
      ...doc,
      // Private files are never served statically; use the authenticated route.
      url: `/api/v1/documents/${doc.id}/file`,
      isDocx: this.isDocx(doc),
      requiresPayment: Boolean(doc.isGenerated && doc.paymentStatus !== 'PAID'),
      downloadUnlocked: !doc.isGenerated || doc.paymentStatus === 'PAID',
      revision: {
        limit,
        used,
        remaining,
        expiresAt: doc.revisionExpiresAt || null,
        timeRemainingMs: expired ? 0 : expiresAt ? Math.max(0, expiresAt.getTime() - Date.now()) : 0,
        status: revisionStatus,
        canRevise: doc.isGenerated ? revisionStatus === 'ACTIVE' : true,
        newPaymentRequired: Boolean(doc.isGenerated && doc.paymentStatus === 'PAID' && revisionStatus !== 'ACTIVE'),
      },
    };
  }

  private isDocx(doc: any) {
    return (
      String(doc.mimeType || '').includes('word') ||
      String(doc.originalName || '').toLowerCase().endsWith('.docx') ||
      String(doc.storageKey || '').toLowerCase().endsWith('.docx')
    );
  }

  private async previewTextFor(buffer: Buffer, mime: string) {
    try {
      if (this.docx.isValidDocx(buffer)) {
        const text = await this.docx.extractText(buffer);
        return text.slice(0, 20000);
      }
    } catch {
      // ignore preview extraction failures
    }
    return null;
  }

  private async verify(advocateId: string, id: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id, advocateId, deletedAt: null },
    });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  private async audit(
    userId: string,
    action: string,
    entity: string,
    entityId: string,
    newValues: any,
  ) {
    if (!userId) return;
    try {
      await this.prisma.auditLog.create({
        data: {
          userId,
          action,
          entity,
          entityId,
          newValues: JSON.stringify(newValues).slice(0, 20000),
        },
      });
    } catch {
      // Auditing must never block the user action.
    }
  }
}

function escapeHtml(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
