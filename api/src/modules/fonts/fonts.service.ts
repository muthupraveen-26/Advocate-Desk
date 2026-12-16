import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import * as path from 'path';

const FONT_TYPES: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const TAMIL_MARUTHAM = 'Tamil Marutham';
const TAMIL_FALLBACK = 'Noto Sans Tamil';

@Injectable()
export class FontsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  async list() {
    const fonts = await this.prisma.fontAsset.findMany({
      where: { isActive: true },
      orderBy: { displayName: 'asc' },
    });
    return fonts.map((font) => this.serialize(font));
  }

  async status() {
    const fonts = await this.list();
    const marutham = fonts.find(
      (font) => font.family.toLowerCase() === TAMIL_MARUTHAM.toLowerCase(),
    );
    const fallback = fonts.find(
      (font) => font.family.toLowerCase() === TAMIL_FALLBACK.toLowerCase(),
    );
    return {
      fonts,
      tamilMarutham: {
        family: TAMIL_MARUTHAM,
        available: Boolean(marutham),
        asset: marutham || null,
      },
      fallback: {
        family: TAMIL_FALLBACK,
        available: Boolean(fallback),
        asset: fallback || null,
      },
      browserFallback: 'sans-serif',
      warning: marutham
        ? 'Tamil Marutham is uploaded and will be offered in the editor.'
        : 'Tamil Marutham is not installed on this server. Upload a licensed Tamil Marutham TTF/OTF in Admin → Fonts. Until then, Tamil text renders with the Noto Sans Tamil or system serif font and may look different from your Word original.',
      limitations:
        'A web font can display Tamil in this editor and can be referenced in the DOCX. Whether PDF or Word on another computer shows the same glyphs depends on that computer having the font installed. Fonts are served only from uploads/public.',
    };
  }

  async upload(userId: string, file: Express.Multer.File, body: any) {
    if (!file?.buffer?.length) throw new BadRequestException('Please choose a font file');
    if (file.size > 12 * 1024 * 1024) {
      throw new BadRequestException('Font files must be 12 MB or smaller');
    }
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!FONT_TYPES[ext]) {
      throw new BadRequestException(
        'Supported font formats are TTF, OTF, WOFF and WOFF2. Tamil Marutham is normally distributed as a TTF or OTF.',
      );
    }
    if (!this.looksLikeFont(file.buffer, ext)) {
      throw new BadRequestException(
        'The uploaded file does not look like a valid font. Choose the original TTF/OTF file rather than a renamed document.',
      );
    }

    const family = this.cleanFamily(
      body?.family || body?.displayName || path.parse(file.originalname).name,
    );
    const displayName = this.cleanFamily(body?.displayName || family);
    const existing = await this.prisma.fontAsset.findUnique({ where: { family } });

    const { key, size } = await this.storage.savePublicFile(
      file.buffer,
      file.originalname,
      'fonts',
    );

    const asset = existing
      ? await this.prisma.fontAsset.update({
          where: { family },
          data: {
            displayName,
            fileName: file.originalname,
            storageKey: key,
            publicUrl: this.storage.getPublicUrl(key),
            mimeType: FONT_TYPES[ext],
            fileSize: size,
            isActive: true,
            uploadedByUserId: userId,
          },
        })
      : await this.prisma.fontAsset.create({
          data: {
            family,
            displayName,
            fileName: file.originalname,
            storageKey: key,
            publicUrl: this.storage.getPublicUrl(key),
            mimeType: FONT_TYPES[ext],
            fileSize: size,
            isActive: true,
            uploadedByUserId: userId,
          },
        });

    if (existing && existing.storageKey && existing.storageKey !== key) {
      await this.storage.deleteFile(existing.storageKey).catch(() => undefined);
    }

    return this.serialize(asset);
  }

  async setActive(id: string, isActive: boolean) {
    const font = await this.prisma.fontAsset.findUnique({ where: { id } });
    if (!font) throw new NotFoundException('Font not found');
    const updated = await this.prisma.fontAsset.update({
      where: { id },
      data: { isActive },
    });
    return this.serialize(updated);
  }

  async remove(id: string) {
    const font = await this.prisma.fontAsset.findUnique({ where: { id } });
    if (!font) throw new NotFoundException('Font not found');
    await this.prisma.fontAsset.update({
      where: { id },
      data: { isActive: false },
    });
    return { success: true };
  }

  private serialize(font: any) {
    return {
      id: font.id,
      family: font.family,
      displayName: font.displayName,
      fileName: font.fileName,
      publicUrl: font.publicUrl,
      mimeType: font.mimeType,
      fileSize: font.fileSize,
      isActive: font.isActive,
      createdAt: font.createdAt,
      updatedAt: font.updatedAt,
    };
  }

  private cleanFamily(value: string) {
    const cleaned = String(value || '')
      .replace(/["'<>{}\\/]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (!cleaned) throw new BadRequestException('A font family name is required');
    return cleaned;
  }

  private looksLikeFont(buffer: Buffer, ext: string) {
    const hex = buffer.subarray(0, 4).toString('hex').toLowerCase();
    if (ext === '.ttf') {
      return ['00010000', '74727565', '74746366'].includes(hex);
    }
    if (ext === '.otf') return ['4f54544f', '74746366'].includes(hex);
    if (ext === '.woff') return hex === '774f4646';
    if (ext === '.woff2') return hex === '774f4632';
    return false;
  }
}
