import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import PizZip from 'pizzip';

const Docxtemplater = require('docxtemplater');
const mammoth = require('mammoth');

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface PlaceholderInfo {
  key: string;
  label: string;
  source?: string;
  value?: string;
}

const PLACEHOLDER_LABELS: Record<string, string> = {
  ADVOCATE_NAME: 'Advocate Name',
  ADVOCATE_BAR_COUNCIL: 'Bar Council Number',
  ADVOCATE_ADDRESS: 'Advocate Office Address',
  ADVOCATE_PHONE: 'Advocate Phone',
  ADVOCATE_EMAIL: 'Advocate Email',
  COURT_NAME: 'Court Name',
  COURT_LOCATION: 'Court Location',
  CASE_NUMBER: 'Case Number',
  CASE_TITLE: 'Case Title',
  CNR_NUMBER: 'CNR Number',
  FILING_NUMBER: 'Filing Number',
  PETITIONER_NAME: 'Petitioner / Appellant',
  RESPONDENT_NAME: 'Respondent',
  CLIENT_NAME: 'Client Name',
  CLIENT_ADDRESS: 'Client Address',
  CLIENT_PHONE: 'Client Phone',
  OPPOSITE_ADVOCATE: 'Opposite Advocate',
  CASE_DATE: 'Case Date',
  DOCUMENT_DATE: 'Document Date',
  DOCUMENT_TITLE: 'Document Title',
  JURISDICTION: 'Jurisdiction',
  POLICE_STATION: 'Police Station',
  YEAR: 'Year',
};

export function placeholderLabel(key: string): string {
  if (PLACEHOLDER_LABELS[key]) return PLACEHOLDER_LABELS[key];
  return key
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const XML_PART = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

/** Merge placeholder tokens that Word split across multiple runs. */
function normaliseSplitPlaceholders(xml: string): string {
  const textNodeRe = /<w:t(\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  const nodes: Array<{ start: number; end: number; open: string; text: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = textNodeRe.exec(xml))) {
    nodes.push({
      start: match.index,
      end: textNodeRe.lastIndex,
      open: `<w:t${match[1] || ''}>`,
      text: match[2],
    });
  }
  if (nodes.length < 2) return xml;

  // Work on a decoded copy only to locate tokens; replacements are applied to
  // the original text node contents in order.
  const combined = nodes.map((n) => n.text).join('');
  const tokenRe = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g;
  const replacements: Array<{ first: number; last: number; before: string; after: string; token: string }> = [];
  while ((match = tokenRe.exec(combined))) {
    const tokenStart = match.index;
    const tokenEnd = tokenStart + match[0].length;
    let offset = 0;
    let first = -1;
    let last = -1;
    let firstLocalStart = 0;
    let lastLocalEnd = 0;
    for (let i = 0; i < nodes.length; i++) {
      const nodeStart = offset;
      const nodeEnd = offset + nodes[i].text.length;
      if (first === -1 && tokenStart >= nodeStart && tokenStart < nodeEnd) {
        first = i;
        firstLocalStart = tokenStart - nodeStart;
      }
      if (tokenEnd > nodeStart && tokenEnd <= nodeEnd) {
        last = i;
        lastLocalEnd = tokenEnd - nodeStart;
        break;
      }
      offset = nodeEnd;
    }
    if (first === -1 || last === -1 || first === last) continue;
    replacements.push({
      first,
      last,
      before: nodes[first].text.slice(0, firstLocalStart),
      after: nodes[last].text.slice(lastLocalEnd),
      token: match[0],
    });
  }
  if (!replacements.length) return xml;

  // Apply from the end so earlier offsets remain valid.
  for (let r = replacements.length - 1; r >= 0; r--) {
    const rep = replacements[r];
    const changed: Array<{ index: number; open: string; text: string }> = [];
    for (let i = rep.first; i <= rep.last; i++) {
      const isFirst = i === rep.first;
      const isLast = i === rep.last;
      changed.push({
        index: i,
        open: nodes[i].open,
        text: isFirst ? `${rep.before}${rep.token}` : isLast ? rep.after : '',
      });
    }
    // Rebuild that XML window using exact node spans.
    let windowStart = nodes[rep.first].start;
    let windowEnd = nodes[rep.last].end;
    const windowXml = xml.slice(windowStart, windowEnd);
    const rebuilt = changed
      .map((n) => `${n.open}${n.text}</w:t>`)
      .join('');
    // Preserve anything between text nodes (run boundaries).
    let cursor = 0;
    let out = '';
    for (let i = rep.first, c = 0; i <= rep.last; i++, c++) {
      const node = nodes[i];
      const relStart = node.start - windowStart;
      const relEnd = node.end - windowStart;
      out += windowXml.slice(cursor, relStart);
      out += `${changed[c].open}${changed[c].text}</w:t>`;
      cursor = relEnd;
    }
    out += windowXml.slice(cursor);
    xml = xml.slice(0, windowStart) + out + xml.slice(windowEnd);
    // Offsets for earlier replacements are before this window, so no reindex needed.
  }
  return xml;
}

function extractTokensFromXml(xml: string): string[] {
  const text = xml
    .replace(/<w:tab[^>]*\/>/g, ' ')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
  const found = new Set<string>();
  const re = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) found.add(m[1]);
  return [...found];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

@Injectable()
export class DocxEngineService {
  private readonly logger = new Logger(DocxEngineService.name);
  private pdfQueue: Promise<any> = Promise.resolve();

  readPartKeys(buffer: Buffer): string[] {
    const zip = new PizZip(buffer);
    return Object.keys(zip.files).filter((k) => XML_PART.test(k));
  }

  isValidDocx(buffer: Buffer): boolean {
    try {
      const zip = new PizZip(buffer);
      return Boolean(zip.file('word/document.xml'));
    } catch {
      return false;
    }
  }

  listPlaceholders(buffer: Buffer): string[] {
    const zip = new PizZip(buffer);
    const found = new Set<string>();
    for (const key of Object.keys(zip.files)) {
      if (!XML_PART.test(key)) continue;
      const xml = zip.file(key)?.asText() || '';
      for (const token of extractTokensFromXml(xml)) found.add(token);
    }
    return [...found];
  }

  countPlaceholders(buffer: Buffer): number {
    const zip = new PizZip(buffer);
    let count = 0;
    for (const key of Object.keys(zip.files)) {
      if (!XML_PART.test(key)) continue;
      const xml = zip.file(key)?.asText() || '';
      const text = xml.replace(/<[^>]+>/g, '');
      const matches = text.match(/\{\{\s*[A-Za-z0-9_]+\s*\}\}/g);
      if (matches) count += matches.length;
    }
    return count;
  }

  /**
   * Replace every configured {{PLACEHOLDER}} and return a new DOCX buffer.
   * The source buffer is never mutated. Values are XML-escaped.
   */
  render(buffer: Buffer, values: Record<string, string>): Buffer {
    const zip = new PizZip(buffer);
    for (const key of Object.keys(zip.files)) {
      if (!XML_PART.test(key)) continue;
      const file = zip.file(key);
      if (!file) continue;
      let xml = file.asText();
      xml = normaliseSplitPlaceholders(xml);
      zip.file(key, xml);
    }
    const normalised = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;

    const normalisedValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(values || {})) {
      normalisedValues[k] = v == null ? '' : String(v);
      normalisedValues[k.toUpperCase()] = v == null ? '' : String(v);
    }

    try {
      const doc = new Docxtemplater(new PizZip(normalised), {
        paragraphLoop: true,
        linebreaks: true,
        delimiters: { start: '{{', end: '}}' },
        nullGetter: () => '',
      });
      doc.render(normalisedValues);
      return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
    } catch (error: any) {
      this.logger.warn(
        `docxtemplater render failed, using text-node fallback: ${error?.message || error}`,
      );
      return this.directReplace(normalised, normalisedValues);
    }
  }

  private directReplace(buffer: Buffer, values: Record<string, string>): Buffer {
    const zip = new PizZip(buffer);
    for (const key of Object.keys(zip.files)) {
      if (!XML_PART.test(key)) continue;
      const file = zip.file(key);
      if (!file) continue;
      let xml = file.asText();
      xml = xml.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_all, token) => {
        const value = values[token] ?? values[String(token).toUpperCase()] ?? '';
        return escapeXml(String(value).replace(/\r?\n/g, ' '));
      });
      zip.file(key, xml);
    }
    return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
  }

  async toHtml(buffer: Buffer): Promise<string> {
    const result = await mammoth.convertToHtml({ buffer });
    return result.value || '';
  }

  async extractText(buffer: Buffer): Promise<string> {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }

  wordCount(text: string): number {
    const trimmed = (text || '').trim();
    if (!trimmed) return 0;
    // Count Tamil and English word groups.
    return trimmed
      .split(/\s+/)
      .filter((word) => /[\u0B80-\u0BFFA-Za-z0-9]/.test(word)).length;
  }

  /**
   * Convert DOCX to PDF using locally installed Microsoft Word, with
   * LibreOffice as a fallback. Never fabricates a PDF.
   */
  async convertToPdf(buffer: Buffer, baseName = 'document'): Promise<Buffer> {
    const run = async () => this.convertToPdfInner(buffer, baseName);
    const next = this.pdfQueue.then(run, run);
    this.pdfQueue = next.catch(() => undefined);
    return next;
  }

  private async convertToPdfInner(buffer: Buffer, baseName: string): Promise<Buffer> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'advocate-desk-pdf-'));
    const safe = (baseName || 'document').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60);
    const docxPath = path.join(dir, `${safe}.docx`);
    const pdfPath = path.join(dir, `${safe}.pdf`);
    fs.writeFileSync(docxPath, buffer);
    try {
      const wordCandidates = [
        process.env.WINWORD_PATH,
        'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
        'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
        'C:\\Program Files\\Microsoft Office\\Office16\\WINWORD.EXE',
      ].filter(Boolean) as string[];
      const word = wordCandidates.find((p) => fs.existsSync(p));

      if (word) {
        const ps = [
          '$ErrorActionPreference = "Stop"',
          `$word = New-Object -ComObject Word.Application`,
          '$word.Visible = $false',
          '$word.DisplayAlerts = 0',
          `$doc = $word.Documents.Open("${docxPath.replace(/"/g, '""')}", $false, $true)`,
          `$doc.SaveAs([ref]"${pdfPath.replace(/"/g, '""')}", [ref]17)`,
          '$doc.Close($false)',
          '$word.Quit()',
        ].join('\r\n');
        const ps1 = path.join(dir, 'convert.ps1');
        fs.writeFileSync(ps1, ps, 'utf8');
        await this.runCommand('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          ps1,
        ]);
      } else {
        const soffice = [
          process.env.LIBREOFFICE_PATH,
          'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
          'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          'soffice',
        ].filter(Boolean).find((p) => p === 'soffice' || fs.existsSync(p));
        if (!soffice) {
          throw new ServiceUnavailableException(
            'PDF conversion is unavailable on this server. Install Microsoft Word or LibreOffice, or set WINWORD_PATH / LIBREOFFICE_PATH.',
          );
        }
        await this.runCommand(soffice as string, [
          '--headless',
          '--convert-to',
          'pdf',
          '--outdir',
          dir,
          docxPath,
        ]);
      }
      if (!fs.existsSync(pdfPath)) {
        throw new ServiceUnavailableException(
          'PDF conversion did not produce a file. Verify that Microsoft Word or LibreOffice can open the document.',
        );
      }
      return fs.readFileSync(pdfPath);
    } finally {
      setTimeout(() => {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {}
      }, 1500);
    }
  }

  private runCommand(file: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      execFile(file, args, { timeout: 120000, windowsHide: true }, (error, _stdout, stderr) => {
        if (error) {
          reject(
            new ServiceUnavailableException(
              `PDF conversion failed: ${(stderr || error.message || '').toString().slice(0, 500)}`,
            ),
          );
        } else resolve();
      });
    });
  }
}
