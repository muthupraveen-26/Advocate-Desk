'use client';

/**
 * WordEditor — SuperDoc (v2.29) based Word editor for Advocate Desk.
 *
 * Replaces the previous contentEditable editor. Real layout benefits verified
 * at runtime (docs/integrations/superdoc.md):
 *   • genuine page-based layout with two-column flow preserved to DOCX
 *   • Layout → Columns (One/Two), Insert → Column Break (native OOXML insert)
 *   • section breaks, page setup and margins via the Document API (sections.*)
 *   • DOCX import of the user's working copy (master templates stay untouched)
 *
 * Revision system: after a verified ₹10 payment the document grants 2 free
 * committed revisions for 12 hours (server-enforced). Save Draft keeps working
 * freely before payment; after payment the Save button commits a revision via
 * POST /documents/:id/revise, and autosave stops (never consumes revisions).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, documentsAPI, documentPaymentsAPI, speechAPI } from '@/lib/api';
import { LegalSpeechDictation, SPEECH_STATUS_LABELS } from '@/lib/speech';
import type { SpeechStatus } from '@/lib/speech';
import { openRazorpayCheckout } from '@/lib/razorpay';
// Vendored copy of superdoc@2.29.0/dist/style.css (the package does not export
// its stylesheet; update this file whenever superdoc is upgraded).
import '@/styles/superdoc.css';

export interface WordDocumentRecord {
  id?: string;
  name?: string;
  originalName?: string;
  title?: string;
  caseId?: string;
  contentHtml?: string;
  updatedAt?: string;
  priceLabel?: string;
  amountLabel?: string;
  fileName?: string;
  documentType?: string;
  status?: string;
  isGenerated?: boolean;
  revision?: unknown;
  [key: string]: unknown;
}

interface WordEditorProps {
  documentId: string;
  initialDocument: WordDocumentRecord;
  onSaved?: (doc: WordDocumentRecord) => void;
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OOXML_W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');

type FontOption = {
  value: string;
  label: string;
  /** Latin / ASCII + hAnsi run font written to the DOCX. */
  ascii: string;
  /** Complex-script font used by Word for Tamil (w:rFonts w:cs). */
  tamil: string;
};

/**
 * Curated bilingual font list.
 *
 * Tamil is a complex script in OOXML: Word paints it from `w:rFonts/@w:cs`
 * rather than `@w:ascii`. Each option therefore carries a Tamil-capable
 * complex-script family as well as the Latin family. This is what makes a
 * font change visible on Tamil text instead of silently keeping the old
 * fallback (the original font-selection bug).
 */
const BASE_FONT_OPTIONS: FontOption[] = [
  { value: 'Noto Sans Tamil', label: 'Noto Sans Tamil — தமிழ் (Unicode)', ascii: 'Noto Sans Tamil', tamil: 'Noto Sans Tamil' },
  { value: 'Noto Serif Tamil', label: 'Noto Serif Tamil — தமிழ் (Unicode serif)', ascii: 'Noto Serif Tamil', tamil: 'Noto Serif Tamil' },
  { value: 'Latha', label: 'Latha — தமிழ் (Windows classic)', ascii: 'Latha', tamil: 'Latha' },
  { value: 'Times New Roman', label: 'Times New Roman (Tamil: Noto Serif)', ascii: 'Times New Roman', tamil: 'Noto Serif Tamil' },
  { value: 'Arial', label: 'Arial (Tamil: Noto Sans)', ascii: 'Arial', tamil: 'Noto Sans Tamil' },
  { value: 'Calibri', label: 'Calibri (Tamil: Noto Sans)', ascii: 'Calibri', tamil: 'Noto Sans Tamil' },
  { value: 'Cambria', label: 'Cambria (Tamil: Noto Serif)', ascii: 'Cambria', tamil: 'Noto Serif Tamil' },
  { value: 'Georgia', label: 'Georgia (Tamil: Noto Serif)', ascii: 'Georgia', tamil: 'Noto Serif Tamil' },
  { value: 'Garamond', label: 'Garamond (Tamil: Noto Serif)', ascii: 'Garamond', tamil: 'Noto Serif Tamil' },
  { value: 'Verdana', label: 'Verdana (Tamil: Noto Sans)', ascii: 'Verdana', tamil: 'Noto Sans Tamil' },
  { value: 'Courier New', label: 'Courier New (Tamil: Noto Sans)', ascii: 'Courier New', tamil: 'Noto Sans Tamil' },
];

function absoluteAssetUrl(url: string) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

function cssString(value: string) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

const AUTO_SAVE_MS = 30_000;

const PAPER_SIZES: Record<string, { width: number; height: number }> = {
  A4: { width: 8.27, height: 11.69 },
  LEGAL: { width: 8.5, height: 14 },
  LETTER: { width: 8.5, height: 11 },
};

const MARGIN_PRESETS: Record<string, { top: number; right: number; bottom: number; left: number }> = {
  court: { top: 1.5, left: 1.75, right: 1, bottom: 1 },
  normal: { top: 1, right: 1, bottom: 1, left: 1 },
  narrow: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 },
};

/** gap is authored in inches (0.5" exports as OOXML w:space="720" twips — verified). */
const COLUMN_GAPS: Record<string, number> = {
  none: 0,
  narrow: 0.25,
  normal: 0.5,
  wide: 1,
};

function formatRemaining(ms: number) {
  if (ms <= 0) return 'expired';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export default function WordEditor({ documentId, initialDocument, onSaved }: WordEditorProps) {
  const [doc, setDoc] = useState<any>(initialDocument);
  const [docName, setDocName] = useState(initialDocument?.name || 'Untitled Document');
  const [activeTab, setActiveTab] = useState<'layout' | 'review'>('layout');
  const [saving, setSaving] = useState(false);
  const [savedStatus, setSavedStatus] = useState<string>(initialDocument?.isGenerated ? 'Draft saved' : 'All changes saved');
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  // SuperDoc runtime
  const [editorReady, setEditorReady] = useState(false);
  const [editorLoading, setEditorLoading] = useState(true);
  const superdocRef = useRef<any>(null);
  const initGuardRef = useRef(false);
  const mountedRef = useRef(true);

  // Layout controls (mirrored from the live document API)
  const [sections, setSections] = useState<any[]>([]);
  const [columns, setColumns] = useState<number>(1);
  const [columnGap, setColumnGap] = useState<string>('normal');
  const [paper, setPaper] = useState<string>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [marginPreset, setMarginPreset] = useState<string>('normal');
  const [zoom, setZoom] = useState(100);
  const [pageCount, setPageCount] = useState(1);
  const [wordStats, setWordStats] = useState({ words: 0, chars: 0 });
  const [fontStatus, setFontStatus] = useState<any>(null);
  const [fontOptions, setFontOptions] = useState<FontOption[]>(BASE_FONT_OPTIONS);
  const [activeFont, setActiveFont] = useState<string>('Times New Roman');
  const [activeFontSize, setActiveFontSize] = useState<number>(12);

  // Speech Dictation
  const [speechActive, setSpeechActive] = useState(false);
  const [speechLang, setSpeechLang] = useState<'ta' | 'en-IN' | 'en-US'>('ta');
  const [transcriptText, setTranscriptText] = useState('');
  const [speechError, setSpeechError] = useState('');
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speechUnsupportedReason, setSpeechUnsupportedReason] = useState('');
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('idle');
  const [dictationSession, setDictationSession] = useState(false);
  const speechRef = useRef<LegalSpeechDictation | null>(null);
  const speechLangRef = useRef<'ta' | 'en-IN' | 'en-US'>('ta');
  /**
   * Cursor anchor captured when dictation starts (and refreshed when the
   * advocate clicks in the document). Recognition callbacks run after focus
   * has moved to the mic button, so reading the live selection at insertion
   * time is what used to drop text in the wrong place or at the document end.
   */
  const dictationAnchorRef = useRef<any>(null);

  // Modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionList, setVersionList] = useState<any[]>([]);
  const [versionLoading, setVersionLoading] = useState(false);

  // Payment + revision entitlement
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<any>(null);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState<any>(null);
  const [pendingDownloadFormat, setPendingDownloadFormat] = useState<'docx' | 'pdf'>('docx');
  const [revisionPanel, setRevisionPanel] = useState<any>(initialDocument?.revision || null);
  // Amount actually due for this document — resolved by the server from the
  // source template's price (never hardcoded). Server 402 payloads and order
  // responses carry amountLabel; state starts with the known ₹10 fallback.
  const [priceLabel, setPriceLabel] = useState<string>(
    initialDocument?.priceLabel || initialDocument?.amountLabel || '₹10',
  );
  const [now, setNow] = useState(() => Date.now());

  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const docRef = useRef<any>(initialDocument);
  const docNameRef = useRef(docName);
  docRef.current = doc;
  docNameRef.current = docName;

  const isGenerated = Boolean(doc?.isGenerated);
  const isPaid = doc?.paymentStatus === 'PAID';
  /** Free-save window: before payment, revisions are unlimited drafts. */
  const canFreeSave = !isGenerated || !isPaid;

  const applyDocument = useCallback((updated: any) => {
    if (!updated) return;
    setDoc((prev: any) => ({ ...prev, ...updated }));
    if (updated.revision) setRevisionPanel(updated.revision);
    onSaved?.(updated);
  }, [onSaved]);

  // ─── SuperDoc lifecycle ───────────────────────────────────────────────────

  const refreshSections = useCallback(async () => {
    try {
      const API = superdocRef.current?.activeEditor?.doc;
      if (!API?.sections?.list) return;
      const list = await API.sections.list();
      const items = list?.items || [];
      setSections(items);
      const cols = items[0]?.columns;
      if (cols?.count) setColumns(Math.min(3, cols.count));
    } catch {
      // Sections info is decorative; never block editing.
    }
  }, []);

  const updateStats = useCallback(async () => {
    try {
      const API = superdocRef.current?.activeEditor?.doc;
      if (!API?.getText) return;
      const text = (await API.getText({})) || '';
      setWordStats({
        words: text.trim().split(/\s+/).filter(Boolean).length,
        chars: text.length,
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fontsAPI_status();
    documentPaymentsAPI.config().then(setPaymentConfig).catch(() => null);
    documentPaymentsAPI
      .documentStatus(documentId)
      .then((status: any) => {
        if (status?.priceLabel) setPriceLabel(status.priceLabel);
        if (status?.revision) setRevisionPanel(status.revision);
      })
      .catch(() => null);

    async function fontsAPI_status() {
      try {
        const res = await api.get('/fonts/status');
        setFontStatus(res.data);
      } catch {
        setFontStatus(null);
      }
    }

    const dict = new LegalSpeechDictation();
    // Direct dictation: every final speech chunk is written straight into the
    // Word document at the current caret (the user's cursor keeps moving where
    // they click, exactly like Word's native dictation). Interim text is only
    // shown live in the status strip — there is no separate review buffer.
    dict.onTranscript = (text: string, isFinal: boolean) => {
      const clean = text.trim();
      if (!clean) return;
      if (!isFinal) {
        setTranscriptText(clean);
        return;
      }
      setTranscriptText('');
      const anchor = dictationAnchorRef.current;
      insertTextAtSelection(` ${clean} `, anchor).then((ok) => {
        if (ok) {
          dirtyRef.current = true;
          speechAPI
            .log({
              documentId,
              language: speechLangRef.current === 'ta' ? 'ta-IN' : speechLangRef.current,
              provider: 'browser-web-speech',
              transcriptLength: clean.length,
            })
            .catch(() => null);
        }
      });
    };
    dict.onError = (err: string) => {
      setSpeechError(err);
      setError(`Voice dictation note: ${err}`);
    };
    dict.onStateChange = (listening: boolean) => {
      setSpeechActive(listening);
      if (!listening) setTranscriptText('');
    };
    dict.onStatusChange = (status: SpeechStatus) => {
      setSpeechStatus(status);
      if (status === 'denied' || status === 'unsupported' || status === 'error') {
        // Keep the session visible so the advocate can Retry or Stop.
      }
      if (status === 'completed' || status === 'idle') setTranscriptText('');
    };
    speechRef.current = dict;
    setSpeechSupported(dict.isSupported());
    setSpeechUnsupportedReason(dict.unsupportedReason());
    setSpeechStatus(dict.isSupported() ? 'idle' : 'unsupported');
    return () => dict.stop();
  }, []);

  // Keep the dictation anchor in sync with the advocate's clicks/keys inside
  // the document. Without this, the first phrase after moving the cursor would
  // still be written at the old location.
  useEffect(() => {
    const host = document.getElementById('superdoc-host');
    if (!host) return;
    const refresh = () => {
      if (dictationSession) void captureDictationAnchor();
    };
    host.addEventListener('mouseup', refresh);
    host.addEventListener('keyup', refresh);
    return () => {
      host.removeEventListener('mouseup', refresh);
      host.removeEventListener('keyup', refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictationSession, editorReady]);

  // Register every uploaded web font with the browser. Without this the DOCX
  // can name a font that the editor cannot actually paint, so selecting it
  // appears to do nothing (the original "stuck on TAU-like font" symptom).
  useEffect(() => {
    let cancelled = false;
    api
      .get('/fonts')
      .then((res) => {
        if (cancelled) return;
        const fonts = Array.isArray(res.data) ? res.data : [];
        const rules = fonts
          .filter((font: any) => font?.family && font?.publicUrl)
          .map((font: any) => {
            const format = String(font.mimeType || '').includes('woff2')
              ? 'woff2'
              : String(font.mimeType || '').includes('woff')
                ? 'woff'
                : String(font.mimeType || '').includes('otf')
                  ? 'opentype'
                  : 'truetype';
            return `@font-face{font-family:'${cssString(font.family)}';src:url('${absoluteAssetUrl(font.publicUrl)}') format('${format}');font-display:swap;}`;
          })
          .join('\n');
        let style = document.getElementById('ad-editor-font-faces') as HTMLStyleElement | null;
        if (!style) {
          style = document.createElement('style');
          style.id = 'ad-editor-font-faces';
          document.head.appendChild(style);
        }
        style.textContent = `\n${rules}\n`;
        const uploaded: FontOption[] = fonts
          .filter((font: any) => font?.family)
          .map((font: any) => ({
            value: String(font.family),
            label: `${font.displayName || font.family} — uploaded web font`,
            ascii: String(font.family),
            tamil: String(font.family),
          }));
        setFontOptions((prev) => {
          const merged = [...prev];
          for (const font of uploaded) {
            if (!merged.some((item) => item.value === font.value)) merged.push(font);
          }
          return merged;
        });
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (initGuardRef.current) return;
    initGuardRef.current = true;

    let checkReady: ReturnType<typeof setInterval> | null = null;
    let loadTimeout: ReturnType<typeof setTimeout> | null = null;
    let loadFailed = false;
    const LOAD_FAILED_MESSAGE =
      'This document could not be opened. The file may be damaged or is not a valid DOCX document. Go back to Documents and upload a valid .docx file.';

    const failLoad = (message: string) => {
      loadFailed = true;
      if (checkReady) clearInterval(checkReady);
      if (loadTimeout) clearTimeout(loadTimeout);
      setEditorReady(false);
      setEditorLoading(false);
      setError(message);
    };

    (async () => {
      try {
        const file = await fetchDocumentFile(documentId);
        if (!file) {
          loadFailed = true;
          setEditorReady(false);
          setEditorLoading(false);
          setError((prev) => prev || LOAD_FAILED_MESSAGE);
          return;
        }
        const mod: any = await import('superdoc');
        const SuperDoc = mod.SuperDoc || mod.default?.SuperDoc || mod.default;

        superdocRef.current = new SuperDoc({
          selector: '#superdoc-host',
          document: file,
          ui: {
            toolbar: { container: '#superdoc-toolbar' },
            comments: false,
            contextMenu: false,
          },
          onContentError: () => failLoad(LOAD_FAILED_MESSAGE),
          onException: () => failLoad(LOAD_FAILED_MESSAGE),
        });

        superdocRef.current.on('editor-update', () => {
          dirtyRef.current = true;
          updateStats();
        });

        superdocRef.current.on('pagination-update', async () => {
          try {
            const pages = document.querySelectorAll('#superdoc-host .superdoc-page, #superdoc-host [data-page]').length;
            setPageCount(Math.max(1, pages));
          } catch {
            setPageCount((p) => p || 1);
          }
        });

        superdocRef.current.on('ready', () => {
          if (!mountedRef.current || loadFailed) return;
          if (loadTimeout) clearTimeout(loadTimeout);
          setEditorReady(true);
          setEditorLoading(false);
          try {
            const z = superdocRef.current.getZoom?.();
            if (z) setZoom(Math.round(z));
          } catch {}
          refreshSections();
          updateStats();
        });

        // Fallback readiness signal (belt & braces for the 'ready' event).
        checkReady = setInterval(() => {
          if (!loadFailed && mountedRef.current && superdocRef.current?.activeEditor) {
            if (checkReady) clearInterval(checkReady);
            if (loadTimeout) clearTimeout(loadTimeout);
            setEditorReady(true);
            setEditorLoading(false);
            refreshSections();
            updateStats();
          }
        }, 500);

        // Watchdog: if the editor never reports ready (for example SuperDoc
        // rejects a malformed DOCX internally), clear the loading overlay and
        // surface a recoverable error instead of spinning forever.
        loadTimeout = setTimeout(() => {
          if (loadFailed || superdocRef.current?.activeEditor) return;
          failLoad(
            'This document is taking too long to open. The file may be damaged or is not a valid DOCX document. Go back to Documents and try again, or upload a valid .docx file.',
          );
        }, 45000);
      } catch (err: any) {
        failLoad(err?.message || 'Failed to initialise the Word editor');
      }
    })();

    return () => {
      mountedRef.current = false;
      if (checkReady) clearInterval(checkReady);
      if (loadTimeout) clearTimeout(loadTimeout);
      try {
        superdocRef.current?.destroy?.();
      } catch {}
      superdocRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  // Revision-window countdown
  useEffect(() => {
    const active = revisionPanel?.status === 'ACTIVE' || revisionPanel?.status === 'EXHAUSTED';
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [revisionPanel?.status]);

  // Autosave — FREE documents only. After a ₹10 payment, autosave never
  // touches the server; committed revisions require an explicit Save click,
  // which then consumes one of the two paid revisions via the server gate.
  useEffect(() => {
    const t = setInterval(() => {
      if (!editorReady || !dirtyRef.current || savingRef.current || paymentModalOpen) return;
      if (!canFreeSave) {
        setSavedStatus('Unsaved changes — use “Save Revision” to commit');
        return;
      }
      handleSave({ silent: true, auto: true });
    }, AUTO_SAVE_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFreeSave, paymentModalOpen, editorReady]);

  useEffect(() => {
    if (revisionPanel?.status === 'ACTIVE') setNow(Date.now());
  }, [revisionPanel?.expiresAt]);

  // ─── Document API helpers ─────────────────────────────────────────────────

  async function fetchDocumentFile(id: string): Promise<File | null> {
    try {
      const res = await api.get(`/documents/${id}/file`, { responseType: 'blob' });
      const name = initialDocument?.originalName || `${initialDocument?.name || 'document'}.docx`;
      const buffer = await res.data.arrayBuffer();
      return new File([buffer], name, { type: DOCX_MIME });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not open this document in the Word editor.');
      return null;
    }
  }

  const firstSectionTarget = () => {
    const sid = sections[0]?.address?.sectionId || sections[0]?.id;
    return sid ? { kind: 'section', sectionId: sid } : null;
  };

  async function apiDoc() {
    return superdocRef.current?.activeEditor?.doc ?? null;
  }

  /**
   * Capture the current caret as the dictation insertion point. A non-empty
   * selection is deliberately collapsed to its end so dictation can never
   * delete text the advocate had selected.
   */
  async function captureDictationAnchor() {
    const docA = await apiDoc();
    if (!docA?.selection?.current) return;
    try {
      const cur = await docA.selection.current();
      const target = cur?.selectionTarget || null;
      if (!target) return;
      dictationAnchorRef.current = cur?.empty
        ? target
        : { kind: 'selection', start: target.end, end: target.end, story: target.story };
    } catch {
      // Keep the previous anchor if the read fails.
    }
  }

  /**
   * Insert plain text at an explicit anchor (or the live caret), preserving
   * surrounding DOCX formatting, then advance the anchor to just after the
   * inserted span so successive phrases append instead of duplicating.
   */
  async function insertTextAtSelection(value: string, anchor?: any) {
    const docA = await apiDoc();
    if (!docA?.insert) {
      setError('The editor is not ready yet. Try dictating again in a moment.');
      return false;
    }
    let target: any = anchor || null;
    if (!target) {
      try {
        const cur = await docA.selection.current();
        target = cur?.selectionTarget || null;
      } catch {
        target = null;
      }
    }
    try {
      const res = target
        ? await docA.insert({ type: 'text', value, target })
        : await docA.insert({ type: 'text', value });
      if (res?.success === false) {
        throw new Error(res?.failure?.code || 'Text insertion failed');
      }
      // Move the dictation anchor to the end of the text we just created.
      const created = res?.effects?.insertedText?.[0]?.selectionTarget;
      if (created?.end) {
        dictationAnchorRef.current = {
          kind: 'selection',
          start: created.end,
          end: created.end,
          story: created.story || target?.story,
        };
      } else {
        await captureDictationAnchor();
      }
      return true;
    } catch (e: any) {
      // Final fallback: append the dictated text at the end of the document.
      try {
        const res = await docA.insert({ type: 'text', value });
        const created = res?.effects?.insertedText?.[0]?.selectionTarget;
        if (created?.end) {
          dictationAnchorRef.current = {
            kind: 'selection',
            start: created.end,
            end: created.end,
            story: created.story,
          };
        }
        setNotice('No cursor position found — the dictated text was added at the end of the document.');
        return true;
      } catch {
        setError(e?.message || 'Could not insert the dictated text');
        return false;
      }
    }
  }

  /** Insert native OOXML at the caret; falls back to end-of-document. */
  async function insertOoxmlAtSelection(value: string, atEndNotice: string) {
    const docA = await apiDoc();
    if (!docA?.insert) return false;
    const namespaces: Record<string, string> = { w: OOXML_W_NS };
    let target: any = null;
    try {
      const cur = await docA.selection.current();
      target = cur?.selectionTarget || null;
    } catch {
      target = null;
    }
    try {
      if (target) {
        const res = await docA.insert({ type: 'ooxml', value, namespaces, target });
        if (res?.success === false) throw new Error(res?.failure?.code || 'insert failed');
      } else {
        await docA.insert({ type: 'ooxml', value, namespaces });
        setNotice(atEndNotice);
      }
      return true;
    } catch (e: any) {
      // Final fallback: append at document end.
      try {
        await docA.insert({ type: 'ooxml', value, namespaces });
        setNotice(atEndNotice);
        return true;
      } catch {
        setError(e?.message || 'Insertion failed');
        return false;
      }
    }
  }

  // ─── Font formatting ──────────────────────────────────────────────────────

  /**
   * Apply a font family/size to the current selection, or to the caret so the
   * next typed characters use it. Writes BOTH the Latin (ascii/hAnsi) and
   * complex-script (cs) run fonts, which is required for Tamil to change.
   */
  const applyFontFormatting = async (familyValue = activeFont, sizeValue = activeFontSize) => {
    const docA = await apiDoc();
    if (!docA?.format?.apply) {
      setError('The formatting engine is not ready yet.');
      return;
    }
    const option =
      fontOptions.find((item) => item.value === familyValue) ||
      BASE_FONT_OPTIONS.find((item) => item.value === familyValue) ||
      { value: familyValue, label: familyValue, ascii: familyValue, tamil: familyValue };
    const inline: any = {
      fontFamily: option.ascii,
      rFonts: {
        ascii: option.ascii,
        hAnsi: option.ascii,
        eastAsia: option.tamil,
        cs: option.tamil,
        hint: 'eastAsia',
      },
    };
    if (Number(sizeValue) >= 6 && Number(sizeValue) <= 96) {
      inline.fontSize = Number(sizeValue);
    }

    try {
      let target: any = null;
      try {
        const current = await docA.selection.current();
        target = current?.selectionTarget || null;
      } catch {
        target = null;
      }
      const result = target
        ? await docA.format.apply({ target, inline })
        : await docA.format.apply({ inline });
      if (result?.success === false) {
        throw new Error(result?.failure?.code || 'Font formatting failed');
      }
      setActiveFont(option.value);
      setActiveFontSize(Number(sizeValue));
      dirtyRef.current = true;
      setSavedStatus('Unsaved changes');
      setNotice(
        `Font applied: ${option.label}. Applies to selected text, or to new text when nothing is selected.`,
      );
      setTimeout(() => setNotice(''), 3500);
    } catch (err: any) {
      setError(err?.message || 'Could not apply the selected font');
    }
  };

  // ─── Layout commands ──────────────────────────────────────────────────────

  const applyColumns = async (count: number, gapKey = columnGap) => {
    const docA = await apiDoc();
    const target = firstSectionTarget();
    if (!docA?.sections?.setColumns || !target) {
      setError('Layout engine is not ready yet.');
      return;
    }
    const res = await docA.sections.setColumns({
      target,
      count,
      gap: COLUMN_GAPS[gapKey] ?? 720,
      equalWidth: true,
    });
    if (res?.success === false) {
      setError(res?.failure?.code || 'Could not change the column layout');
    } else {
      setColumns(count);
      dirtyRef.current = true;
      refreshSections();
    }
  };

  const applyGap = async (gapKey: string) => {
    setColumnGap(gapKey);
    if (columns > 1) applyColumns(columns, gapKey);
  };

  const insertColumnBreak = async () => {
    const ok = await insertOoxmlAtSelection(
      '<w:p><w:r><w:br w:type="column"/></w:r></w:p>',
      'No cursor position found — the column break was added at the end of the document.',
    );
    if (ok) dirtyRef.current = true;
  };

  const insertSectionBreak = async () => {
    const docA = await apiDoc();
    if (!docA?.create?.sectionBreak) {
      setError('Section breaks are not available in this editor build.');
      return;
    }
    const res = await docA.create.sectionBreak({ at: { kind: 'documentEnd' } });
    if (res?.success === false) {
      setError(res?.failure?.code || 'Could not insert the section break');
    } else {
      dirtyRef.current = true;
      refreshSections();
      setNotice('Section break inserted at the end of the document.');
    }
  };

  const applyPageSetup = async (nextPaper = paper, nextOrientation = orientation) => {
    setPaper(nextPaper);
    setOrientation(nextOrientation);
    const docA = await apiDoc();
    const target = firstSectionTarget();
    if (!docA?.sections?.setPageSetup || !target) return;
    const base = PAPER_SIZES[nextPaper] || PAPER_SIZES.A4;
    const isLandscape = nextOrientation === 'landscape';
    const width = isLandscape ? base.height : base.width;
    const height = isLandscape ? base.width : base.height;
    const res = await docA.sections.setPageSetup({ target, width, height, orientation: nextOrientation });
    if (res?.success === false) setError(res?.failure?.code || 'Could not change page setup');
    else dirtyRef.current = true;
  };

  const applyMargins = async (preset: string) => {
    setMarginPreset(preset);
    const docA = await apiDoc();
    const target = firstSectionTarget();
    if (!docA?.sections?.setPageMargins || !target) return;
    const res = await docA.sections.setPageMargins({ target, ...MARGIN_PRESETS[preset] });
    if (res?.success === false) setError(res?.failure?.code || 'Could not change margins');
    else dirtyRef.current = true;
  };

  const applyZoom = (value: number) => {
    const clamped = Math.min(150, Math.max(50, Math.round(value)));
    setZoom(clamped);
    try {
      superdocRef.current?.setZoom?.(clamped);
    } catch {}
  };

  // ─── Export + save + revisions ────────────────────────────────────────────

  const exportCurrentDocx = async (): Promise<File | null> => {
    const sd = superdocRef.current;
    if (!sd?.export) return null;
    const blob = await sd.export({
      exportType: ['docx'],
      exportedName: docNameRef.current || 'document',
      // CRITICAL: SuperDoc defaults `triggerDownload` to true, which made every
      // autosave/manual save silently download a DOCX. Saving a working copy
      // must only return bytes to upload — never touch the browser download.
      triggerDownload: false,
    });
    const found: any = Array.isArray(blob) ? blob[0] : blob;
    if (!found) return null;
    const safe = (docNameRef.current || 'document').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 150) || 'document';
    return new File([found], `${safe}.docx`, { type: DOCX_MIME });
  };

  const handleSave = async (opts: { silent?: boolean; auto?: boolean } = {}) => {
    if (savingRef.current) return;
    if (!editorReady) {
      if (!opts.silent) {
        setSavedStatus('Document not loaded');
        setError(
          'This document is not loaded in the editor, so there is nothing to save. Go back to Documents and try opening or uploading a valid .docx file.',
        );
      }
      return;
    }
    const currentDoc = docRef.current;
    const generated = Boolean(currentDoc?.isGenerated);
    const paid = currentDoc?.paymentStatus === 'PAID';
    const committedRevision = generated && paid;

    savingRef.current = true;
    setSaving(true);
    if (!opts.silent) setSavedStatus('Saving...');
    setError('');

    try {
      const file = await exportCurrentDocx();
      if (!file) throw new Error('Could not export the edited document');

      const formData = new FormData();
      formData.append('file', file, file.name);
      formData.append('name', docNameRef.current || file.name.replace(/\.docx$/i, ''));

      const updated = committedRevision
        ? await documentsAPI.reviseDocx(documentId, formData)
        : await documentsAPI.saveDocx(documentId, formData);

      dirtyRef.current = false;
      applyDocument(updated);
      if (committedRevision) {
        const rev = updated?.revision;
        setSavedStatus(
          opts.auto ? ' autosave skipped (paid doc)' : `Revision saved — ${rev?.remaining ?? '?'} of ${rev?.limit ?? 2} free revisions left`,
        );
      } else if (!opts.auto) {
        setSavedStatus('All changes saved');
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const data = err?.response?.data || {};
      if (committedRevision && (status === 402 || status === 403)) {
        // Entitlement exhausted or expired — the server is the source of truth.
        if (data.revision) setRevisionPanel({ ...revisionPanel, ...data.revision });
        setSavedStatus('Revisions locked');
        setPaymentModalOpen(true);
        setError(data.message || `Your revision window ended. Pay ${priceLabel} to unlock two more revisions.`);
      } else if (opts.silent) {
        setSavedStatus('Autosave failed — retrying soon');
      } else {
        setError(data.message || err?.message || 'Failed to save the document');
        setSavedStatus('Save failed');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleOpenPreview = async () => {
    try {
      const data = await documentsAPI.preview(documentId);
      setPreviewHtml(data.html || '');
      setPreviewOpen(true);
    } catch {
      setError('Preview could not be generated.');
    }
  };

  const handleOpenVersions = async () => {
    setVersionsOpen(true);
    setVersionLoading(true);
    try {
      const versions = await documentsAPI.versions(documentId);
      setVersionList(versions || []);
    } catch {
      setVersionList([]);
    } finally {
      setVersionLoading(false);
    }
  };

  const reloadEditorFile = async () => {
    try {
      const file = await fetchDocumentFile(documentId);
      const ed: any = superdocRef.current?.activeEditor;
      if (file && ed?.replaceFile) await ed.replaceFile(file);
      else if (file) window.location.reload();
      refreshSections();
      updateStats();
    } catch {
      window.location.reload();
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!confirm('Restore this version? A new version snapshot will be created.')) return;
    try {
      applyDocument(await documentsAPI.restoreVersion(documentId, versionId));
      setVersionsOpen(false);
      setSavedStatus('Version restored');
      dirtyRef.current = false;
      await reloadEditorFile();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to restore version');
    }
  };

  const triggerDownload = async (format: 'docx' | 'pdf') => {
    setPendingDownloadFormat(format);
    setError('');
    const currentDoc = docRef.current;
    if (currentDoc?.isGenerated && currentDoc?.paymentStatus !== 'PAID') {
      setPaymentModalOpen(true);
      return;
    }
    await executeFileDownload(format);
  };

  const refreshEntitlement = async () => {
    try {
      const status = await documentPaymentsAPI.documentStatus(documentId);
      if (status) {
        setRevisionPanel({ ...revisionPanel, ...status.revision });
        if (status.paymentStatus) setDoc((prev: any) => ({ ...prev, paymentStatus: status.paymentStatus }));
      }
    } catch {
      // keep the panel as-is
    }
  };

  const executeFileDownload = async (format: 'docx' | 'pdf') => {
    try {
      setSavedStatus(`Preparing ${format.toUpperCase()} download...`);
      const blob =
        format === 'pdf'
          ? await documentsAPI.downloadPdf(documentId)
          : await documentsAPI.download(documentId, 'docx');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${docName.replace(/[^A-Za-z0-9_-]+/g, '_')}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSavedStatus('Download complete');
    } catch (err: any) {
      if (err?.response?.status === 402) {
        setPaymentModalOpen(true);
      } else {
        setError(err?.response?.data?.message || `Failed to download ${format.toUpperCase()}`);
        setSavedStatus('Download error');
      }
    }
  };

  const handleProceedPayment = async () => {
    setPaymentProcessing(true);
    setError('');
    try {
      const orderData = await documentPaymentsAPI.createOrder(documentId);
      if (orderData.amountLabel) setPriceLabel(orderData.amountLabel);

      if (orderData.alreadyPaid) {
        await refreshEntitlement();
        setDoc((prev: any) => ({ ...prev, paymentStatus: 'PAID' }));
        setPaymentModalOpen(false);
        setPaymentProcessing(false);
        if (pendingDownloadFormat) executeFileDownload(pendingDownloadFormat);
        return;
      }

      if (!orderData.keyId) {
        throw new Error(
          orderData.message ||
            'Razorpay keys are not configured on the server. Add RAZORPAY_MODE + test keys (rzp_test_…) in api/.env.',
        );
      }

      await openRazorpayCheckout({
        keyId: orderData.keyId,
        orderId: orderData.orderId,
        amount: orderData.amount || 1000,
        currency: orderData.currency || 'INR',
        documentId,
        documentName: docNameRef.current,
        onSuccess: async (paymentResult) => {
          try {
            const verifyRes: any = await documentPaymentsAPI.verify({
              documentId,
              razorpay_order_id: paymentResult.razorpay_order_id,
              razorpay_payment_id: paymentResult.razorpay_payment_id,
              razorpay_signature: paymentResult.razorpay_signature,
            });

            if (verifyRes?.verified || verifyRes?.success) {
              // Unlock state comes from the server, never from this callback.
              setPaymentModalOpen(false);
              setPaymentProcessing(false);
              setSavedStatus('Payment verified — downloads unlocked');
              if (verifyRes.amountLabel) setPriceLabel(verifyRes.amountLabel);
              await refreshEntitlement();
              setDoc((prev: any) => ({ ...prev, paymentStatus: 'PAID' }));
              setPaymentSuccess({
                documentName: verifyRes.documentName || docNameRef.current,
                paymentId: verifyRes.paymentId || paymentResult.razorpay_payment_id,
                orderId: verifyRes.orderId || paymentResult.razorpay_order_id,
                amount: verifyRes.amount,
                amountLabel: verifyRes.amountLabel,
                paidAt: verifyRes.paidAt || new Date().toISOString(),
                format: pendingDownloadFormat,
              });
            } else {
              setError('Payment could not be verified on the server. No unlock was granted.');
              setPaymentProcessing(false);
            }
          } catch (verErr: any) {
            setError(verErr?.response?.data?.message || 'Payment verification failed');
            setPaymentProcessing(false);
          }
        },
        onDismiss: () => {
          setPaymentProcessing(false);
          setError(
            'Checkout was closed before payment completed. If money was debited, Razorpay will confirm it automatically. You can retry safely.',
          );
        },
        onError: (pErr: any) => {
          setError(pErr?.message || 'Razorpay checkout encountered an issue');
          setPaymentProcessing(false);
        },
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to initiate payment');
      setPaymentProcessing(false);
    }
  };

  // ─── Dictation ────────────────────────────────────────────────────────────

  const toggleSpeech = () => {
    if (!speechRef.current) return;
    if (!speechRef.current.isSupported()) {
      const reason =
        speechUnsupportedReason ||
        'Voice recognition is not supported in this browser. Use Google Chrome or Microsoft Edge over a secure (https or localhost) connection.';
      setError(reason);
      setSpeechError(reason);
      setSpeechStatus('unsupported');
      return;
    }
    if (dictationSession) {
      speechRef.current.stop();
      setDictationSession(false);
    } else {
      setSpeechError('');
      setError('');
      speechLangRef.current = speechLang;
      speechRef.current.setLanguage(speechLang === 'ta' ? 'ta-IN' : speechLang);
      // Capture the caret BEFORE the mic button takes focus.
      void captureDictationAnchor();
      setDictationSession(true);
      const ok = speechRef.current.start();
      if (!ok) {
        setDictationSession(false);
        setError('Could not start voice recognition. Check microphone permission and try again.');
      }
    }
  };

  const pauseSpeech = () => {
    speechRef.current?.pause();
  };

  const resumeSpeech = () => {
    setSpeechError('');
    void captureDictationAnchor();
    speechRef.current?.resume();
  };

  const stopSpeech = () => {
    speechRef.current?.stop();
    setDictationSession(false);
  };

  const retrySpeech = () => {
    setSpeechError('');
    setError('');
    void captureDictationAnchor();
    setDictationSession(true);
    speechRef.current?.retry();
  };

  const changeSpeechLanguage = (value: 'ta' | 'en-IN' | 'en-US') => {
    setSpeechLang(value);
    speechLangRef.current = value;
    speechRef.current?.setLanguage(value === 'ta' ? 'ta-IN' : value);
  };

  // ─── Revision panel render data ───────────────────────────────────────────

  const rp = revisionPanel || {};
  const rpStatus = rp.status || (isGenerated ? (isPaid ? 'ACTIVE' : 'NONE') : 'NONE');
  const rpLimit = rp.limit ?? 2;
  const rpUsed = rp.used ?? 0;
  const expiresAt = rp.expiresAt ? new Date(rp.expiresAt).getTime() : null;
  const timeLeft = expiresAt ? Math.max(0, expiresAt - now) : 0;
  const newPaymentRequired = isGenerated && isPaid && rpStatus !== 'ACTIVE';

  return (
    <div className="word-editor-wrapper">
      {/* ─── Top Header Bar ────────────────────────────────────────── */}
      <div className="word-editor-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
          <Link
            href={doc?.caseId ? `/dashboard/cases/${doc.caseId}` : '/dashboard/documents'}
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          >
            ← Back
          </Link>

          <input
            className="word-doc-title-input"
            value={docName}
            onChange={(e) => {
              setDocName(e.target.value);
              dirtyRef.current = true;
              setSavedStatus('Unsaved changes');
            }}
            title="Click to rename document"
          />

          <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>
            {doc?.category?.replace(/_/g, ' ') || doc?.type || 'Legal Draft'}
          </span>

          {isGenerated && (
            <span
              className={`badge ${isPaid ? 'badge-success' : 'badge-warning'}`}
              style={{ fontSize: '0.72rem', letterSpacing: '0.5px' }}
            >
              {isPaid ? '✓ PAID (₹10)' : 'DRAFT (PAY ₹10 ON DOWNLOAD)'}
            </span>
          )}
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenPreview}
            style={{ fontSize: '0.8rem', padding: '6px 12px' }}
          >
            👁 Preview
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenVersions}
            style={{ fontSize: '0.8rem', padding: '6px 12px' }}
          >
            🕒 Versions (v{doc?.currentVersion || 1})
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleSave()}
            disabled={saving || (!editorReady && !(error && !editorLoading))}
            style={{ fontSize: '0.8rem', padding: '6px 14px' }}
            title={
              canFreeSave
                ? 'Save a free draft version (unlimited before payment)'
                : 'Commit one of the 2 free revisions included with your ₹10 payment'
            }
          >
            {saving ? 'Saving...' : canFreeSave ? '💾 Save Draft' : `🔖 Save Revision (${Math.max(0, rpLimit - rpUsed)}/${rpLimit} left)`}
          </button>

          <div style={{ display: 'inline-flex', borderRadius: 'var(--border-radius-sm)', overflow: 'hidden' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => triggerDownload('docx')}
              style={{ padding: '7px 14px', fontSize: '0.82rem', fontWeight: 600 }}
            >
              ↓ Download DOCX {isGenerated && !isPaid ? '(₹10)' : ''}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => triggerDownload('pdf')}
              style={{
                padding: '7px 12px',
                fontSize: '0.82rem',
                borderLeft: '1px solid rgba(0,0,0,0.25)',
              }}
              title="Download PDF"
            >
              PDF
            </button>
          </div>
        </div>
      </div>

      {/* ─── Error / Info / Notice banners ───────────────────────────── */}
      {error && (
        <div
          style={{
            background: 'rgba(239,83,80,0.12)',
            borderLeft: '4px solid var(--status-danger)',
            padding: '10px 18px',
            fontSize: '0.85rem',
            color: 'var(--status-danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{error}</span>
          <button
            onClick={() => setError('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {notice && (
        <div
          style={{
            background: 'rgba(197,161,91,0.12)',
            borderLeft: '4px solid var(--gold-primary)',
            padding: '10px 18px',
            fontSize: '0.85rem',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{notice}</span>
          <button
            onClick={() => setNotice('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── ₹10 Payment & Revision Entitlement Panel ───────────────── */}
      {isGenerated && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
            padding: '9px 18px',
            background: isPaid
              ? 'rgba(46,125,50,0.08)'
              : 'linear-gradient(90deg, rgba(197,161,91,0.14), rgba(255,167,38,0.05))',
            borderBottom: '1px solid var(--border-primary)',
            fontSize: '0.8rem',
          }}
        >
          {/* Payment state */}
          <span style={{ fontWeight: 700, color: isPaid ? 'var(--status-success)' : 'var(--status-warning)' }}>
            {isPaid ? '● PAID' : '○ UNLOCKED WITH ₹10'} — ₹10 one-time payment
          </span>

          <span
            style={{
              color: isPaid ? 'var(--status-success)' : 'var(--text-muted)',
              fontWeight: 600,
            }}
          >
            {isPaid ? '.DOWNLOADS UNLOCKED' : '.,Downloads locked'}
          </span>

          {/* Revision counters */}
          <span style={{ color: newPaymentRequired ? 'var(--status-danger)' : 'var(--text-secondary)' }}>
            {canFreeSave ? (
              <>Revisions: unlimited free drafts (pay ₹10 to unlock final download)</>
            ) : newPaymentRequired ? (
              <strong>
                Revisions locked · {rpUsed}/{rpLimit} used ·{' '}
                {rpStatus === 'EXPIRED' ? '12-HOUR WINDOW EXPIRED' : 'BOTH FREE REVISIONS USED'}
              </strong>
            ) : (
              <>
                Revisions used: <strong>{rpUsed}/{rpLimit}</strong> · Time left:{' '}
                <strong>{formatRemaining(timeLeft)}</strong> · <span style={{ color: 'var(--status-success)' }}>EDITING UNLOCKED</span>
              </>
            )}
          </span>

          {newPaymentRequired && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setPendingDownloadFormat('docx');
                setPaymentModalOpen(true);
              }}
              style={{ fontSize: '0.78rem', padding: '5px 12px' }}
            >
              Pay ₹10 Again — Unlock 2 More Revisions
            </button>
          )}
        </div>
      )}

      {/* ─── Editor ribbon ───────────────────────────────────────────── */}
      <div className="word-ribbon">
        <div className="word-ribbon-tabs">
          <button
            type="button"
            className={`word-ribbon-tab ${activeTab === 'layout' ? 'active' : ''}`}
            onClick={() => setActiveTab('layout')}
          >
            Document Layout
          </button>
          <button
            type="button"
            className={`word-ribbon-tab ${activeTab === 'review' ? 'active' : ''}`}
            onClick={() => setActiveTab('review')}
          >
            Review & Zoom
          </button>

          <div className="word-dictation-status" aria-live="polite">
            <span
              className={`word-dictation-dot ${
                speechActive ? 'listening' : dictationSession ? 'paused' : ''
              }`}
            />
            <span>
              {dictationSession
                ? `${SPEECH_STATUS_LABELS[speechStatus]} · ${
                    speechLang === 'ta' ? 'Tamil' : speechLang === 'en-US' ? 'English (US)' : 'English (India)'
                  }`
                : speechSupported
                  ? 'Dictation ready'
                  : 'Dictation unavailable'}
            </span>
          </div>
        </div>

        <div className="word-ribbon-bar">
          {/* ─── Dictation group: always visible, never scrolled off ─── */}
          <div className="word-toolbar-group word-dictation-group" role="group" aria-label="Voice dictation">
            <button
              type="button"
              className={`word-mic-btn ${speechActive ? 'listening' : ''}`}
              onClick={toggleSpeech}
              disabled={!speechSupported && !dictationSession}
              aria-disabled={!speechSupported && !dictationSession}
              aria-pressed={dictationSession}
              title={
                speechSupported
                  ? 'Start dictation — recognised text is inserted at the cursor'
                  : speechUnsupportedReason ||
                    'Voice recognition is unavailable. Use Chrome or Edge over HTTPS.'
              }
              style={!speechSupported ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
            >
              <span aria-hidden="true">🎤</span>
              <span>{dictationSession ? 'Stop Dictation' : 'Dictate'}</span>
            </button>

            <select
              className="word-select"
              value={speechLang}
              onChange={(e) => changeSpeechLanguage(e.target.value as 'ta' | 'en-IN' | 'en-US')}
              style={{ fontSize: '0.75rem', height: '30px' }}
              title="Dictation language"
              aria-label="Dictation language"
            >
              <option value="ta">தமிழ் (Tamil · ta-IN)</option>
              <option value="en-IN">English (India · en-IN)</option>
              <option value="en-US">English (US · en-US)</option>
            </select>

            {speechActive && (
              <button
                type="button"
                className="word-btn"
                onClick={pauseSpeech}
                title="Pause dictation (microphone is released; resume when ready)"
              >
                ⏸ Pause
              </button>
            )}
            {dictationSession && !speechActive && (
              <button
                type="button"
                className="word-btn"
                onClick={resumeSpeech}
                title="Resume dictation at the current cursor"
              >
                ▶ Resume
              </button>
            )}
            {dictationSession && (
              <button
                type="button"
                className="word-btn"
                onClick={stopSpeech}
                title="Stop dictation and close the session"
              >
                ⏹ Stop
              </button>
            )}
            {(speechStatus === 'error' || speechStatus === 'denied') && (
              <button
                type="button"
                className="word-btn"
                onClick={retrySpeech}
                title="Retry dictation"
              >
                ↻ Retry
              </button>
            )}
          </div>

          {/* Font family + size: genuinely applies to selected text or the
              caret's pending run formatting, including Tamil complex script. */}
          <div className="word-toolbar-group" style={{ gap: '6px' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
              Font:
            </label>
            <select
              className="word-select"
              value={activeFont}
              onChange={(e) => applyFontFormatting(e.target.value, activeFontSize)}
              disabled={!editorReady}
              title="Applies to selected text. With no selection, new text uses this font."
              style={{ minWidth: '230px' }}
            >
              {fontOptions.map((font) => (
                <option key={font.value} value={font.value}>
                  {font.label}
                </option>
              ))}
            </select>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Size:</label>
            <select
              className="word-select"
              value={String(activeFontSize)}
              onChange={(e) => applyFontFormatting(activeFont, Number(e.target.value))}
              disabled={!editorReady}
              title="Applies to selected text or new text"
              style={{ width: '78px' }}
            >
              {[8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36].map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', maxWidth: '170px' }}>
              Tamil uses the complex-script face
            </span>
          </div>

          {activeTab === 'layout' && (
            <>
              {/* Columns */}
              <div className="word-toolbar-group">
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                  Layout → Columns:
                </label>
                <select
                  className="word-select"
                  value={String(columns)}
                  onChange={(e) => applyColumns(Number(e.target.value))}
                  disabled={!editorReady}
                  title="Word columns flow left → right → next page"
                >
                  <option value="1">One</option>
                  <option value="2">Two</option>
                  <option value="3">Three</option>
                </select>

                <select
                  className="word-select"
                  value={columnGap}
                  onChange={(e) => applyGap(e.target.value)}
                  disabled={!editorReady || columns < 2}
                  title="Spacing between columns"
                >
                  <option value="none">No gap</option>
                  <option value="narrow">Narrow spacing (0.25&quot;)</option>
                  <option value="normal">Normal spacing (0.5&quot;)</option>
                  <option value="wide">Wide spacing (1&quot;)</option>
                </select>
              </div>

              {/* Breaks */}
              <div className="word-toolbar-group">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={insertColumnBreak}
                  disabled={!editorReady}
                  style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                  title="Insert → Column Break (flows remaining text into the right column)"
                >
                  ⇥ Column Break
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={insertSectionBreak}
                  disabled={!editorReady}
                  style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                  title="Insert → Section Break (start a new section at the end of the document)"
                >
                  ▤ Section Break
                </button>
              </div>

              {/* Page setup */}
              <div className="word-toolbar-group">
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                  Paper:
                </label>
                <select
                  className="word-select"
                  value={paper}
                  onChange={(e) => applyPageSetup(e.target.value, orientation)}
                  disabled={!editorReady}
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="LEGAL">Legal (8.5 × 14 in)</option>
                  <option value="LETTER">Letter (8.5 × 11 in)</option>
                </select>

                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                  Orientation:
                </label>
                <select
                  className="word-select"
                  value={orientation}
                  onChange={(e) => applyPageSetup(paper, e.target.value as any)}
                  disabled={!editorReady}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>

                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                  Margins:
                </label>
                <select
                  className="word-select"
                  value={marginPreset}
                  onChange={(e) => applyMargins(e.target.value)}
                  disabled={!editorReady}
                >
                  <option value="court">Court Standard (Top 1.5&quot;, Left 1.75&quot;)</option>
                  <option value="normal">Normal (1&quot; all sides)</option>
                  <option value="narrow">Narrow (0.5&quot;)</option>
                </select>
              </div>
            </>
          )}

          {activeTab === 'review' && (
            <>
              <div className="word-toolbar-group">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                  style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                >
                  🖨 Print
                </button>
              </div>

              <div className="word-toolbar-group">
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                  Zoom (use Ctrl+F in the toolbar search for Find):
                </span>
                <button
                  type="button"
                  className="word-btn"
                  onClick={() => applyZoom(zoom - 10)}
                  title="Zoom Out"
                >
                  -
                </button>
                <span style={{ fontSize: '0.78rem', minWidth: '40px', textAlign: 'center' }}>{zoom}%</span>
                <button
                  type="button"
                  className="word-btn"
                  onClick={() => applyZoom(zoom + 10)}
                  title="Zoom In"
                >
                  +
                </button>
                <button type="button" className="word-btn" onClick={() => applyZoom(100)} title="Reset zoom">
                  100%
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ─── SuperDoc formatting toolbar (built-in) ───────────────────── */}
      <div
        id="superdoc-toolbar"
        style={{
          background: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-primary)',
          minHeight: editorReady ? undefined : '44px',
        }}
      />

      {/* ─── SuperDoc canvas workspace ─────────────────────────────────── */}
      <div className="word-canvas-scroll" style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <div id="superdoc-host" style={{ width: '100%', flex: 1, minHeight: '60vh' }} />
        {editorLoading && (
          <div className="loading-page" style={{ position: 'absolute', inset: 0, background: 'var(--bg-primary)' }}>
            <div className="spinner" />
            <p style={{ color: 'var(--text-muted)', marginTop: '12px', fontSize: '0.85rem' }}>
              Opening document with full Word fidelity...
            </p>
          </div>
        )}
        {!editorLoading && !editorReady && error && (
          <div
            role="alert"
            className="loading-page"
            style={{ position: 'absolute', inset: 0, background: 'var(--bg-primary)', padding: '24px', textAlign: 'center' }}
          >
            <h3 style={{ fontSize: '1.05rem', marginBottom: '8px' }}>Could not open this document</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: '480px' }}>
              The file may be damaged or is not a valid DOCX document. Go back to Documents and upload a valid Microsoft Word (.docx) file.
            </p>
            <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
              <a href="/dashboard/documents" className="btn btn-primary">
                Back to Documents
              </a>
              <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
                Try Again
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ─── Editor Status Bar ─────────────────────────────────────── */}
      <div className="word-editor-statusbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <span className="word-status-item">
            📄 {paper} ({orientation}) · {pageCount} page{pageCount === 1 ? '' : 's'}
          </span>
          <span className="word-status-item">
            ✍ {wordStats.words} words · {wordStats.chars} characters
          </span>
          <span className="word-status-item" style={{ color: 'var(--gold-primary)' }}>
            🔤 Tamil & English support
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {fontStatus && (
            <span
              className="word-status-item"
              title={fontStatus?.warning}
              style={{
                color: fontStatus?.tamilMarutham?.available
                  ? 'var(--status-success)'
                  : 'var(--status-warning)',
              }}
            >
              {fontStatus?.tamilMarutham?.available ? '● Marutham Active' : '○ Tamil Unicode (Noto)'}
            </span>
          )}

          <span
            className="word-status-item"
            style={{
              color:
                savedStatus.startsWith('All changes') || savedStatus.startsWith('Revision saved') || savedStatus.startsWith('Payment verified')
                  ? 'var(--status-success)'
                  : 'var(--gold-primary)',
            }}
          >
            {saving ? '⏳ Saving...' : savedStatus}
          </span>
        </div>
      </div>

      {/* ─── Live Dictation Strip (text goes straight into the document) ───── */}
      {dictationSession && (
        <div className="speech-panel" role="status" aria-live="polite">
          <div className="speech-panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                className={`word-dictation-dot ${speechActive ? 'listening' : 'paused'}`}
                style={{ fontSize: '1.1rem' }}
              />
              <strong style={{ fontSize: '0.85rem' }}>
                {SPEECH_STATUS_LABELS[speechStatus]} —{' '}
                {speechLang === 'ta'
                  ? 'தமிழ் (Tamil · ta-IN)'
                  : speechLang === 'en-US'
                    ? 'English (US · en-US)'
                    : 'English (India · en-IN)'}
              </strong>
            </div>
            <button
              onClick={stopSpeech}
              title="Stop dictation"
              aria-label="Stop dictation"
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
          <div className="speech-panel-body">
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', minHeight: '1.2em', margin: 0 }}>
              {speechError ? (
                <span style={{ color: 'var(--status-danger)' }}>{speechError}</span>
              ) : transcriptText ? (
                <em>…{transcriptText}</em>
              ) : speechActive ? (
                'Speak naturally — each phrase is inserted at the cursor. Click inside the document to move the insertion point.'
              ) : speechStatus === 'denied' || speechStatus === 'unsupported' || speechStatus === 'error' ? (
                'Dictation is not running. Fix the microphone/browser issue, then press Retry.'
              ) : (
                'Paused. Press Resume to continue at the current cursor.'
              )}
            </p>
            <div className="speech-panel-actions">
              {speechActive ? (
                <button type="button" className="btn btn-secondary" onClick={pauseSpeech}>
                  Pause
                </button>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={resumeSpeech}>
                  Resume
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={stopSpeech}>
                Stop
              </button>
              {(speechStatus === 'denied' || speechStatus === 'error') && (
                <button type="button" className="btn btn-primary" onClick={retrySpeech}>
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Read-Only Preview Modal ───────────────────────────────── */}
      {previewOpen && (
        <div className="modal-overlay" onClick={() => setPreviewOpen(false)}>
          <div
            className="modal"
            style={{ maxWidth: '850px', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">Document Preview — {docName}</h2>
              <button className="modal-close" onClick={() => setPreviewOpen(false)}>
                ✕
              </button>
            </div>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                background: '#fff',
                color: '#111',
                padding: '40px',
                fontFamily: 'Times New Roman, serif',
                lineHeight: 1.6,
              }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Draft preview is completely free to view.
              </span>
              <button className="btn btn-secondary" onClick={() => setPreviewOpen(false)}>
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Version History Modal ─────────────────────────────────── */}
      {versionsOpen && (
        <div className="modal-overlay" onClick={() => setVersionsOpen(false)}>
          <div className="modal" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Version History</h2>
              <button className="modal-close" onClick={() => setVersionsOpen(false)}>
                ✕
              </button>
            </div>
            <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
              {versionLoading ? (
                <div style={{ padding: '30px', textAlign: 'center' }}>
                  <div className="spinner" />
                </div>
              ) : versionList.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', padding: '20px', textAlign: 'center' }}>
                  No previous versions recorded yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {versionList.map((ver) => (
                    <div
                      key={ver.id}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-secondary)',
                        borderRadius: 'var(--border-radius)',
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <strong>Version {ver.version}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {new Date(ver.createdAt).toLocaleString('en-IN')} ·{' '}
                          {Math.round(ver.fileSize / 1024)} KB
                        </div>
                        {ver.notes && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {ver.notes}
                          </div>
                        )}
                      </div>
                      <button
                        className="btn btn-secondary"
                        onClick={() => handleRestoreVersion(ver.id)}
                        style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setVersionsOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── ₹10 Pay-Per-Document Razorpay Modal ────────────────────── */}
      {paymentModalOpen && (
        <div className="payment-modal-overlay">
          <div className="payment-modal-card">
            <button
              onClick={() => setPaymentModalOpen(false)}
              style={{
                position: 'absolute',
                top: '16px',
                right: '16px',
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '1.2rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>

            <div className="payment-seal-badge">⚖</div>

            <span className="payment-amount-tag">
              {newPaymentRequired ? 'Revision & Download Entitlement' : 'Official Legal Document Download'}
            </span>
            <div className="payment-amount-display">{priceLabel}</div>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
              {newPaymentRequired
                ? `Your previous entitlement for ${docName} has ended — pay once more for a fresh entitlement.`
                : `One-time fee for ${docName}`}
            </p>

            <div className="payment-features-list">
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>
                  Unlocks <strong>both DOCX and PDF</strong> downloads
                </span>
              </div>
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>
                  Includes <strong>2 free revisions within 12 hours</strong> of this payment
                </span>
              </div>
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Never auto-charged — every payment is an explicit click by you</span>
              </div>
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Secure payment via Razorpay (UPI, Card, NetBanking)</span>
              </div>
            </div>

            {paymentConfig && !paymentConfig.configured && (
              <div
                style={{
                  background: 'rgba(255,167,38,0.1)',
                  border: '1px solid rgba(255,167,38,0.3)',
                  borderRadius: 'var(--border-radius)',
                  padding: '10px 14px',
                  fontSize: '0.78rem',
                  color: 'var(--status-warning)',
                  marginBottom: '16px',
                  textAlign: 'left',
                }}
              >
                <strong>Razorpay Test Mode Notice:</strong>{' '}
                {paymentConfig.message || 'Server Razorpay keys are not configured yet.'} Configure
                RAZORPAY_MODE + RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET in api/.env to enable payments.
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleProceedPayment}
              disabled={paymentProcessing}
              style={{
                width: '100%',
                padding: '14px',
                fontSize: '1.05rem',
                fontWeight: 700,
                justifyContent: 'center',
                boxShadow: '0 4px 16px rgba(197, 161, 91, 0.3)',
              }}
            >
              {paymentProcessing ? 'Connecting to Razorpay...' : `Pay ${priceLabel} & Unlock`}
            </button>

            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '14px' }}>
              Instant Razorpay verification · Payment ID and Order ID are shown as your payment reference
            </p>
          </div>
        </div>
      )}

      {/* ─── Payment success confirmation ──────────────────────────── */}
      {paymentSuccess && (
        <div className="modal-overlay" onClick={() => setPaymentSuccess(null)}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Payment Successful</h2>
              <button className="modal-close" onClick={() => setPaymentSuccess(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div style={{ textAlign: 'center', marginBottom: 18 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    background: 'rgba(56,142,60,0.14)',
                    color: 'var(--status-success)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.7rem',
                    fontWeight: 700,
                  }}
                >
                  ✓
                </div>
                <p style={{ marginTop: 10, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  Your payment was verified by Razorpay. The document download is now unlocked.
                </p>
              </div>

              <div style={{ display: 'grid', gap: 10, fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Document</span>
                  <strong style={{ textAlign: 'right' }}>{paymentSuccess.documentName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Amount paid</span>
                  <strong>{paymentSuccess.amountLabel || priceLabel}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Razorpay Payment ID</span>
                  <span style={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'right' }}>{paymentSuccess.paymentId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Razorpay Order ID</span>
                  <span style={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'right' }}>{paymentSuccess.orderId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Date &amp; time</span>
                  <span>{new Date(paymentSuccess.paidAt).toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setPaymentSuccess(null)}>Close</button>
              <button
                className="btn btn-primary"
                onClick={() => executeFileDownload(paymentSuccess.format || 'docx')}
              >
                Download {String(paymentSuccess.format || 'docx').toUpperCase()}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
