import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';

/**
 * Local disk storage.
 *
 * Private assets (documents, templates, versions) are stored directly under
 * LOCAL_UPLOAD_DIR and are NEVER served statically. Public assets (currently
 * only licensed web fonts) are stored under LOCAL_UPLOAD_DIR/public and are
 * served read-only at /uploads.
 */
@Injectable()
export class StorageService {
  private uploadDir = process.env.LOCAL_UPLOAD_DIR || './uploads';

  async saveFile(
    buffer: Buffer,
    originalName: string,
    advocateId: string,
    mimeType: string,
  ): Promise<{ key: string; size: number }> {
    const ext = this.safeExtension(originalName);
    const key = `${advocateId}/${uuidv4()}${ext}`;
    this.write(key, buffer);
    return { key, size: buffer.length };
  }

  async savePublicFile(
    buffer: Buffer,
    originalName: string,
    folder = 'fonts',
  ): Promise<{ key: string; size: number }> {
    const ext = this.safeExtension(originalName);
    const key = `public/${folder}/${uuidv4()}${ext}`;
    this.write(key, buffer);
    return { key, size: buffer.length };
  }

  getFilePath(key: string): string {
    return path.join(this.uploadDir, key);
  }

  /** Only keys under public/ are exposed via the static /uploads mount. */
  getPublicUrl(key: string): string {
    const normalised = key.replace(/\\/g, '/');
    if (normalised.startsWith('public/')) {
      return `/uploads/${normalised.slice('public/'.length)}`;
    }
    return `/uploads/${normalised}`;
  }

  async deleteFile(key: string): Promise<void> {
    const fullPath = this.getFilePath(key);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  }

  async fileExists(key: string): Promise<boolean> {
    return fs.existsSync(this.getFilePath(key));
  }

  /** Real write/read/delete probe used by the admin health check. */
  async checkHealth(): Promise<{ connected: boolean; type: string; error: string | null }> {
    const type = (process.env.STORAGE_TYPE || 'local').toLowerCase();
    if (type !== 'local') {
      return {
        connected: false,
        type,
        error: `Storage type "${type}" is configured but only local storage is implemented in this build.`,
      };
    }
    try {
      fs.mkdirSync(this.uploadDir, { recursive: true });
      const probe = path.join(this.uploadDir, `.health-${uuidv4()}.tmp`);
      fs.writeFileSync(probe, 'ok');
      const content = fs.readFileSync(probe, 'utf8');
      fs.unlinkSync(probe);
      return {
        connected: content === 'ok',
        type,
        error: content === 'ok' ? null : 'Storage probe returned unexpected content',
      };
    } catch (error: any) {
      return { connected: false, type, error: String(error?.message || error).slice(0, 300) };
    }
  }

  getFileBuffer(key: string): Buffer {
    const fullPath = this.getFilePath(key);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Stored file not found: ${key}`);
    }
    return fs.readFileSync(fullPath);
  }

  private write(key: string, buffer: Buffer) {
    const fullPath = this.getFilePath(key);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fullPath, buffer);
  }

  private safeExtension(originalName: string): string {
    const ext = path.extname(originalName || '').toLowerCase();
    if (!ext || ext.length > 10 || !/^\.[a-z0-9]+$/.test(ext)) return '';
    return ext;
  }
}
