'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { libraryAPI } from '@/lib/api';
import { LegalSpeechDictation, SPEECH_STATUS_LABELS } from '@/lib/speech';
import type { SpeechLanguage, SpeechStatus } from '@/lib/speech';

const REF_TYPES = ['ALL', 'CASE_LAW', 'STATUTE', 'ARTICLE', 'LEGAL_FORM', 'BARE_ACT', 'OTHER'];

const SEARCH_CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'case-name', label: 'Case Name' },
  { value: 'citation', label: 'Citation' },
  { value: 'case-number', label: 'Case Number' },
  { value: 'court', label: 'Court' },
  { value: 'judge', label: 'Judge' },
  { value: 'act-section', label: 'Act & Section' },
  { value: 'keywords', label: 'Legal Keywords' },
];

const STATES = [
  'andhra-pradesh', 'assam', 'bihar', 'chhattisgarh', 'delhi', 'goa', 'gujarat',
  'haryana', 'himachal-pradesh', 'jammu-and-kashmir', 'jharkhand', 'karnataka',
  'kerala', 'madhya-pradesh', 'maharashtra', 'odisha', 'puducherry', 'punjab',
  'rajasthan', 'sikkim', 'tamil-nadu', 'telangana', 'uttar-pradesh', 'uttarakhand',
  'west-bengal',
];

const VOICE_LANGUAGES: { value: 'ta' | 'en-IN' | 'en-US'; code: SpeechLanguage; label: string }[] = [
  { value: 'ta', code: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { value: 'en-IN', code: 'en-IN', label: 'English (India)' },
  { value: 'en-US', code: 'en-US', label: 'English (US)' },
];

type LegalResult = {
  id: string;
  title: string;
  level: string;
  courtName: string;
  citation: string | null;
  neutralCitation: string | null;
  scrCitation: string | null;
  citationAvailable: boolean;
  caseNumber: string | null;
  caseType: string | null;
  judgmentDate: string | null;
  year: number | null;
  judges: string[];
  benchSize: number | null;
  snippet: string | null;
  snippetLabel: string | null;
  approximate: boolean;
  exactMatch?: boolean;
  matchKind?: string;
  source: { name: string; type: string; official: boolean; url: string };
  sourceUrl: string | null;
  pdfUrl: string | null;
  accessAvailability: string;
  officialLinks: Array<{ id: string; name: string; official: boolean; url: string; note: string }>;
};

const emptyFilters = {
  court: '',
  state: '',
  yearFrom: '',
  yearTo: '',
  dateFrom: '',
  dateTo: '',
  citation: '',
  judge: '',
  act: '',
  section: '',
  caseType: '',
  sort: 'relevance',
};

function formatDate(value?: string | null) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

function historyKey() {
  if (typeof window === 'undefined') return null;
  try {
    const user = JSON.parse(localStorage.getItem('ad_user') || '{}');
    return `ad_legal_search_history_${user?.id || 'anon'}`;
  } catch {
    return 'ad_legal_search_history_anon';
  }
}

export default function LibraryPage() {
  const [tab, setTab] = useState<'research' | 'references'>('research');

  // ── Research search ────────────────────────────────────────────────
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [filters, setFilters] = useState({ ...emptyFilters });
  const [showFilters, setShowFilters] = useState(false);
  const [courts, setCourts] = useState<any[]>([]);
  const [sources, setSources] = useState<any>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchData, setSearchData] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<string[]>([]);
  const [savedMsg, setSavedMsg] = useState('');

  // ── Personal references ────────────────────────────────────────────
  const [refs, setRefs] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [refLoading, setRefLoading] = useState(true);
  const [refType, setRefType] = useState('ALL');
  const [bookmarked, setBookmarked] = useState(false);
  const [refSearch, setRefSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', type: 'CASE_LAW', citation: '', url: '' });

  // ── Voice search ───────────────────────────────────────────────────
  const [voiceLang, setVoiceLang] = useState<'ta' | 'en-IN' | 'en-US'>('ta');
  const [voiceStatus, setVoiceStatus] = useState<SpeechStatus>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceUnsupported, setVoiceUnsupported] = useState('');
  const [voiceSession, setVoiceSession] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState('');
  const voiceRef = useRef<LegalSpeechDictation | null>(null);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // ── Init sources/courts/history/voice ──────────────────────────────
  useEffect(() => {
    libraryAPI.courts().then((data) => setCourts(Array.isArray(data?.data) ? data.data : [])).catch(() => null);
    libraryAPI.sources().then(setSources).catch(() => null);
    const key = historyKey();
    if (key) {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(raw)) setHistory(raw.slice(0, 8));
      } catch {}
    }
  }, []);

  useEffect(() => {
    const dict = new LegalSpeechDictation();
    dict.onTranscript = (text, isFinal) => {
      if (isFinal) {
        const clean = text.trim();
        if (!clean) return;
        // Insert into the search field only — never auto-search.
        setQuery((prev) => {
          const next = (prev ? `${prev} ` : '') + clean;
          queryRef.current = next;
          return next;
        });
        setVoiceInterim('');
        // Recognition is continuous: after committing a final phrase keep the
        // status as Listening so the mic indicator never says "Completed"
        // while the microphone is still active. Stop sets the final state.
        setVoiceStatus('listening');
      } else {
        setVoiceInterim(text.trim());
      }
    };
    dict.onError = (message) => setVoiceError(message);
    dict.onStateChange = (listening) => {
      if (listening) setVoiceStatus('listening');
    };
    dict.onStatusChange = (status) => {
      setVoiceStatus(status);
      if (status === 'denied' || status === 'unsupported' || status === 'error') {
        setVoiceSession(true);
      }
      if (status === 'idle') setVoiceInterim('');
    };
    voiceRef.current = dict;
    setVoiceSupported(dict.isSupported());
    setVoiceUnsupported(dict.unsupportedReason());
    if (!dict.isSupported()) setVoiceStatus('unsupported');
    return () => dict.stop();
  }, []);

  const startVoice = () => {
    const dict = voiceRef.current;
    if (!dict) return;
    if (!dict.isSupported()) {
      setVoiceError(
        voiceUnsupported ||
          'Speech recognition is not available in this browser. Use Google Chrome or Microsoft Edge over HTTPS.',
      );
      setVoiceStatus('unsupported');
      return;
    }
    setVoiceError('');
    setVoiceInterim('');
    dict.setLanguage(VOICE_LANGUAGES.find((l) => l.value === voiceLang)?.code || 'ta-IN');
    setVoiceSession(true);
    const ok = dict.start();
    if (!ok) setVoiceStatus('error');
  };

  const stopVoice = () => {
    voiceRef.current?.stop();
    setVoiceSession(false);
    setVoiceInterim('');
  };

  const retryVoice = () => {
    setVoiceError('');
    setVoiceInterim('');
    setVoiceSession(true);
    voiceRef.current?.retry();
  };

  const changeVoiceLang = (value: 'ta' | 'en-IN' | 'en-US') => {
    setVoiceLang(value);
    voiceRef.current?.setLanguage(VOICE_LANGUAGES.find((l) => l.value === value)?.code || 'ta-IN');
  };

  // ── Research search execution ──────────────────────────────────────
  const runSearch = useCallback(
    async (targetPage = 1, queryOverride?: string) => {
      // Pressing Search (or Enter) is an explicit review step: release the
      // microphone first so no late transcript can mutate the field after the
      // advocate has started the search.
      if (voiceSession) {
        voiceRef.current?.stop();
        setVoiceSession(false);
        setVoiceInterim('');
      }
      const q = (queryOverride ?? queryRef.current).trim();
      const effCategory = category;
      const hasFilter = Object.entries(filters).some(
        ([key, value]) => key !== 'sort' && String(value).trim() !== '',
      );
      if (!q && !hasFilter) {
        setSearchError('Enter a search term, or choose at least one filter.');
        return;
      }
      setSearching(true);
      setSearchError('');
      setPage(targetPage);
      try {
        const court = courts.find((c) => c.id === filters.court);
        const params: any = {
          q: q || undefined,
          category: effCategory,
          page: targetPage,
          pageSize: 10,
          sort: filters.sort || 'relevance',
          court: filters.court || undefined,
          courtLevel: court?.level || undefined,
          state: filters.state || undefined,
          yearFrom: filters.yearFrom || undefined,
          yearTo: filters.yearTo || undefined,
          dateFrom: filters.dateFrom || undefined,
          dateTo: filters.dateTo || undefined,
          citation: filters.citation || undefined,
          judge: filters.judge || undefined,
          act: filters.act || undefined,
          section: filters.section || undefined,
          caseType: filters.caseType || undefined,
        };
        const data = await libraryAPI.search(params);
        setSearchData(data);
        if (q) {
          setHistory((prev) => {
            const next = [q, ...prev.filter((item) => item !== q)].slice(0, 8);
            const key = historyKey();
            if (key) {
              try {
                localStorage.setItem(key, JSON.stringify(next));
              } catch {}
            }
            return next;
          });
        }
      } catch (err: any) {
        setSearchData(null);
        setSearchError(
          err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            'The legal source could not complete this search. Please retry.',
        );
      } finally {
        setSearching(false);
      }
    },
    [category, filters, courts, voiceSession],
  );

  const clearHistory = () => {
    setHistory([]);
    const key = historyKey();
    if (key) localStorage.removeItem(key);
  };

  const saveResult = async (result: LegalResult) => {
    try {
      await libraryAPI.create({
        title: result.title,
        type: 'CASE_LAW',
        citation: result.citation || '',
        url: result.sourceUrl || '',
        content: [
          result.courtName,
          result.caseNumber ? `Case No: ${result.caseNumber}` : '',
          result.judgmentDate ? `Judgment: ${result.judgmentDate}` : '',
          result.snippet || '',
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 1000),
      });
      setSavedMsg(`Saved “${result.title.slice(0, 60)}…” to My References.`);
      setTimeout(() => setSavedMsg(''), 4000);
    } catch (err: any) {
      setSavedMsg(err?.response?.data?.message || 'Could not save this reference.');
      setTimeout(() => setSavedMsg(''), 4000);
    }
  };

  // ── Personal references ────────────────────────────────────────────
  const loadRefs = useCallback(async () => {
    setRefLoading(true);
    try {
      const data = await libraryAPI.list({
        type: refType !== 'ALL' ? refType : undefined,
        bookmarked: bookmarked ? 'true' : undefined,
        search: refSearch || undefined,
      });
      setRefs(data.data || []);
      setMeta(data.meta || {});
    } catch {
      setRefs([]);
      setMeta({});
    } finally {
      setRefLoading(false);
    }
  }, [refType, bookmarked, refSearch]);

  useEffect(() => {
    if (tab !== 'references') return;
    const t = setTimeout(loadRefs, 300);
    return () => clearTimeout(t);
  }, [tab, loadRefs]);

  const handleAdd = async (e: any) => {
    e.preventDefault();
    await libraryAPI.create(form);
    setShowAdd(false);
    setForm({ title: '', content: '', type: 'CASE_LAW', citation: '', url: '' });
    loadRefs();
  };

  const toggleBookmark = async (id: string) => {
    await libraryAPI.toggleBookmark(id);
    loadRefs();
  };

  const set = (k: string) => (e: any) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const setFilter = (k: string, value: string) => setFilters((prev) => ({ ...prev, [k]: value }));

  const totalPages = useMemo(() => {
    if (!searchData?.total || !searchData?.pageSize) return 0;
    return Math.min(1000, Math.ceil(searchData.total / searchData.pageSize));
  }, [searchData]);

  const activeFilterCount = Object.entries(filters).filter(
    ([key, value]) => key !== 'sort' && String(value).trim() !== '',
  ).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Legal Library</h1>
          <p className="page-subtitle">
            Indian case-law research and your saved references
          </p>
        </div>
      </div>

      <div className="lib-tabs" role="tablist" aria-label="Legal Library sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'research'}
          className={`lib-tab ${tab === 'research' ? 'active' : ''}`}
          onClick={() => setTab('research')}
        >
          Case Law Search
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'references'}
          className={`lib-tab ${tab === 'references' ? 'active' : ''}`}
          onClick={() => setTab('references')}
        >
          My References {meta.total ? `(${meta.total})` : ''}
        </button>
      </div>

      {tab === 'research' && (
        <>
          <div className="card lib-search-card">
            <div className="lib-search-row">
              <select
                className="form-select lib-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Search category"
              >
                {SEARCH_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div className="search-wrapper lib-search-input">
                <span className="search-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                </span>
                <input
                  className="search-input"
                  placeholder="Case name, citation, case number, judge, Act/section or keywords…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runSearch(1);
                  }}
                  aria-label="Legal search query"
                />
              </div>

              <button
                type="button"
                className={`lib-mic-btn ${voiceStatus === 'listening' ? 'listening' : ''}`}
                onClick={voiceSession ? stopVoice : startVoice}
                title={
                  voiceSupported
                    ? 'Voice search — recognised text goes into the field; review it, then press Search'
                    : voiceUnsupported || 'Voice search is unavailable in this browser'
                }
                aria-label={voiceSession ? 'Stop voice search' : 'Start voice search'}
                aria-pressed={voiceSession}
                data-testid="legal-voice-btn"
              >
                <span aria-hidden="true">🎤</span>
              </button>

              <button
                type="button"
                className="btn btn-primary lib-search-btn"
                onClick={() => runSearch(1)}
                disabled={searching}
                data-testid="legal-search-btn"
              >
                {searching ? 'Searching…' : 'Search'}
              </button>
            </div>

            <div className="lib-voice-row">
              <label className="lib-voice-label">
                Voice language
                <select
                  className="form-select"
                  value={voiceLang}
                  onChange={(e) => changeVoiceLang(e.target.value as 'ta' | 'en-IN' | 'en-US')}
                  aria-label="Voice search language"
                >
                  {VOICE_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label} · {l.code}
                    </option>
                  ))}
                </select>
              </label>

              <span className={`lib-voice-status status-${voiceStatus}`} aria-live="polite">
                {SPEECH_STATUS_LABELS[voiceStatus]}
                {voiceInterim ? ` — …${voiceInterim}` : ''}
              </span>

              {voiceSession && voiceStatus !== 'listening' && (
                <button type="button" className="btn btn-secondary" onClick={retryVoice}>
                  Retry
                </button>
              )}
              {voiceSession && (
                <button type="button" className="btn btn-secondary" onClick={stopVoice}>
                  Stop
                </button>
              )}
              {!voiceSupported && (
                <span className="lib-voice-hint">
                  {voiceUnsupported || 'Use Chrome or Edge over HTTPS for voice search.'}
                </span>
              )}
              {voiceError && <span className="lib-voice-error">{voiceError}</span>}
            </div>

            <div className="lib-filter-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
              >
                {showFilters ? 'Hide filters' : 'Advanced filters'}
                {activeFilterCount ? ` · ${activeFilterCount}` : ''}
              </button>
              {history.length > 0 && (
                <div className="lib-history">
                  <span className="lib-history-label">Recent:</span>
                  {history.map((item) => (
                    <button
                      type="button"
                      key={item}
                      className="lib-history-chip"
                      onClick={() => {
                        setQuery(item);
                        runSearch(1, item);
                      }}
                      title={item}
                    >
                      {item.length > 34 ? `${item.slice(0, 34)}…` : item}
                    </button>
                  ))}
                  <button type="button" className="lib-history-clear" onClick={clearHistory}>
                    Clear
                  </button>
                </div>
              )}
            </div>

            {showFilters && (
              <div className="lib-filters">
                <label>
                  Court
                  <select
                    className="form-select"
                    value={filters.court}
                    onChange={(e) => setFilter('court', e.target.value)}
                  >
                    <option value="">All integrated courts</option>
                    {courts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.level === 'sc' ? ' (Supreme Court)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  State
                  <select
                    className="form-select"
                    value={filters.state}
                    onChange={(e) => setFilter('state', e.target.value)}
                  >
                    <option value="">All states / UTs</option>
                    {STATES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase())}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Year from
                  <input
                    className="form-input"
                    type="number"
                    min={1950}
                    max={2100}
                    value={filters.yearFrom}
                    onChange={(e) => setFilter('yearFrom', e.target.value)}
                    placeholder="1950"
                  />
                </label>
                <label>
                  Year to
                  <input
                    className="form-input"
                    type="number"
                    min={1950}
                    max={2100}
                    value={filters.yearTo}
                    onChange={(e) => setFilter('yearTo', e.target.value)}
                    placeholder="2026"
                  />
                </label>
                <label>
                  Judgment date from
                  <input
                    className="form-input"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => setFilter('dateFrom', e.target.value)}
                    max={filters.dateTo || undefined}
                  />
                </label>
                <label>
                  Judgment date to
                  <input
                    className="form-input"
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => setFilter('dateTo', e.target.value)}
                    min={filters.dateFrom || undefined}
                  />
                </label>
                <label>
                  Citation availability
                  <select
                    className="form-select"
                    value={filters.citation}
                    onChange={(e) => setFilter('citation', e.target.value)}
                  >
                    <option value="">Any</option>
                    <option value="available">Citation available</option>
                    <option value="unavailable">No citation held</option>
                  </select>
                </label>
                <label>
                  Judge
                  <input
                    className="form-input"
                    value={filters.judge}
                    onChange={(e) => setFilter('judge', e.target.value)}
                    placeholder="e.g. Arijit Pasayat"
                  />
                </label>
                <label>
                  Act
                  <input
                    className="form-input"
                    value={filters.act}
                    onChange={(e) => setFilter('act', e.target.value)}
                    placeholder="e.g. Negotiable Instruments Act"
                  />
                </label>
                <label>
                  Section
                  <input
                    className="form-input"
                    value={filters.section}
                    onChange={(e) => setFilter('section', e.target.value)}
                    placeholder="e.g. 138"
                  />
                </label>
                <label>
                  Case category
                  <input
                    className="form-input"
                    value={filters.caseType}
                    onChange={(e) => setFilter('caseType', e.target.value)}
                    placeholder="e.g. criminal"
                  />
                </label>
                <label>
                  Sort
                  <select
                    className="form-select"
                    value={filters.sort}
                    onChange={(e) => setFilter('sort', e.target.value)}
                  >
                    <option value="relevance">Relevance</option>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </label>
                <div className="lib-filter-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setFilters({ ...emptyFilters })}
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            )}
          </div>

          {savedMsg && <div className="lib-banner info">{savedMsg}</div>}

          {searchError && (
            <div className="lib-banner error">
              <span>{searchError}</span>
              <button type="button" className="btn btn-secondary" onClick={() => runSearch(page)}>
                Retry
              </button>
            </div>
          )}

          {searching && (
            <div className="lib-results-loading" aria-live="polite">
              <div className="spinner" />
              <p>Searching the integrated legal archive…</p>
            </div>
          )}

          {!searching && searchData && (
            <>
              <div className="lib-result-meta">
                <span>
                  <strong>{searchData.total}</strong> result{searchData.total === 1 ? '' : 's'}
                  {searchData.totalIsPageOnly ? ' (this page)' : ''}
                  {searchData.cached ? ' · cached' : ''} · {searchData.tookMs} ms
                </span>
                <span className={`lib-source-badge ${searchData.sourceStatus?.official ? 'official' : 'third-party'}`}>
                  {searchData.sourceStatus?.official ? 'Official source' : 'Third-party open archive'} ·{' '}
                  {searchData.sourceStatus?.name}
                </span>
              </div>

              {searchData.notices?.map((notice: any) => (
                <div key={notice.code} className="lib-banner warning">
                  {notice.message}
                </div>
              ))}

              {searchData.results?.length === 0 ? (
                <div className="empty-state">
                  <h3>No matching judgments found</h3>
                  <p>
                    The integrated archive returned no records for this query. Nothing has been generated to fill
                    the page. Try a broader term or use an external source below.
                  </p>
                </div>
              ) : (
                <div className="lib-results">
                  {searchData.results.map((result: LegalResult) => (
                    <article className="card lib-result-card" key={result.id}>
                      <div className="lib-result-head">
                        <h3>{result.title}</h3>
                        {result.exactMatch && (
                          <span className="lib-chip exact">
                            {result.matchKind === 'cnr' ? 'Exact CNR match' : 'Exact citation match'}
                          </span>
                        )}
                        {result.approximate && <span className="lib-chip">Approximate match</span>}
                      </div>

                      <dl className="lib-result-grid">
                        <div>
                          <dt>Court</dt>
                          <dd>{result.courtName}</dd>
                        </div>
                        <div>
                          <dt>Citation</dt>
                          <dd>
                            {result.citation ? (
                              result.citation
                            ) : (
                              <span className="lib-muted">Not held by the integrated source</span>
                            )}
                          </dd>
                        </div>
                        {result.caseNumber && (
                          <div>
                            <dt>Case number</dt>
                            <dd>{result.caseNumber}</dd>
                          </div>
                        )}
                        <div>
                          <dt>Judgment date</dt>
                          <dd>{formatDate(result.judgmentDate) || <span className="lib-muted">Not supplied</span>}</dd>
                        </div>
                        {result.judges.length > 0 && (
                          <div className="lib-result-span">
                            <dt>Judge{result.judges.length > 1 ? 's' : ''}</dt>
                            <dd>{result.judges.join(', ')}</dd>
                          </div>
                        )}
                      </dl>

                      {result.snippet && (
                        <div className="lib-snippet">
                          <span className="lib-snippet-label">{result.snippetLabel || 'Source snippet'}</span>
                          <p>{result.snippet}</p>
                        </div>
                      )}

                      <div className="lib-result-foot">
                        <div className="lib-result-source">
                          <span className={`lib-source-badge ${result.source.official ? 'official' : 'third-party'}`}>
                            {result.source.official ? 'Official' : 'Third-party'} · {result.source.name}
                          </span>
                          <span className="lib-muted">{result.accessAvailability}</span>
                        </div>
                        <div className="lib-result-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => saveResult(result)}
                          >
                            Save to My References
                          </button>
                          {result.sourceUrl && (
                            <a
                              className="btn btn-primary"
                              href={result.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Open Source Record
                            </a>
                          )}
                          {result.pdfUrl && (
                            <a
                              className="btn btn-secondary"
                              href={result.pdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Source PDF
                            </a>
                          )}
                        </div>
                      </div>

                      {result.officialLinks?.length > 0 && (
                        <div className="lib-official-links">
                          <span className="lib-muted">Verify on:</span>
                          {result.officialLinks.map((link) => (
                            <a
                              key={link.id}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={link.note}
                            >
                              {link.official ? '🏛' : '🔗'} {link.name}
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {totalPages > 1 && (
                <div className="lib-pagination">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page <= 1 || searching}
                    onClick={() => runSearch(page - 1)}
                  >
                    ← Previous
                  </button>
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={page >= totalPages || searching}
                    onClick={() => runSearch(page + 1)}
                  >
                    Next →
                  </button>
                </div>
              )}

              {searchData.externalLinks?.length > 0 && (
                <div className="card lib-external-card">
                  <h3>Search official and other public sources</h3>
                  <p className="lib-muted">
                    These are external search links. Advocate Desk has not retrieved results from them, and no
                    judgment or citation is generated here.
                  </p>
                  <div className="lib-external-links">
                    {searchData.externalLinks.map((link: any) => (
                      <a
                        key={link.id}
                        className="lib-external-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <strong>
                          {link.official ? '🏛 Official' : '🔗 Third-party'} · {link.name}
                        </strong>
                        <span>{link.note}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {!searching && !searchData && !searchError && (
            <div className="lib-empty-prompt">
              <h3>Search Indian case law</h3>
              <p>
                Search by case name, citation, case number, court, judge, Act/section or legal keywords. Results come
                from a free, anonymous archive of Indian court records; every result links back to its source.
              </p>
              <p className="lib-muted">
                Commercial reporter citations (AIR, SCC, SCC OnLine, Manupatra) are not held by the integrated archive.
                When a query uses one, Advocate Desk says so and offers official external search links instead of
                inventing a match.
              </p>
              {sources?.integrated?.length > 0 && (
                <div className="lib-source-list">
                  {sources.integrated.map((source: any) => (
                    <div key={source.id} className="lib-source-item">
                      <strong>{source.name}</strong> — {source.coverage}
                      <div>
                        <a href={source.url} target="_blank" rel="noopener noreferrer">
                          {source.url}
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'references' && (
        <>
          <div className="card mb-4" style={{ padding: '14px 20px' }}>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="search-wrapper" style={{ flex: 1, minWidth: '200px' }}>
                <span className="search-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                </span>
                <input
                  className="search-input"
                  placeholder="Search saved references…"
                  value={refSearch}
                  onChange={(e) => setRefSearch(e.target.value)}
                />
              </div>
              <select
                className="form-select"
                style={{ width: 'auto' }}
                value={refType}
                onChange={(e) => setRefType(e.target.value)}
              >
                {REF_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'ALL' ? 'All Types' : t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  fontSize: '0.875rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <input type="checkbox" checked={bookmarked} onChange={(e) => setBookmarked(e.target.checked)} />
                Bookmarked only
              </label>
              <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
                + Add Reference
              </button>
            </div>
          </div>

          {refLoading ? (
            <div className="loading-page">
              <div className="spinner" />
            </div>
          ) : refs.length === 0 ? (
            <div className="empty-state">
              <h3>No references found</h3>
              <p>Save results from case-law search, or add case laws, statutes and articles manually.</p>
              <button className="btn btn-primary" style={{ marginTop: '12px' }} onClick={() => setShowAdd(true)}>
                Add Reference
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {refs.map((ref) => (
                <div key={ref.id} className="card" style={{ padding: '16px 20px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {ref.title}
                        </h3>
                        <span className="badge badge-gold">{ref.type?.replace(/_/g, ' ')}</span>
                      </div>
                      {ref.citation && (
                        <div
                          style={{
                            fontSize: '0.78rem',
                            color: 'var(--gold-primary)',
                            marginTop: '4px',
                            fontStyle: 'italic',
                          }}
                        >
                          {ref.citation}
                        </div>
                      )}
                      {ref.content && (
                        <p
                          style={{
                            fontSize: '0.82rem',
                            color: 'var(--text-secondary)',
                            marginTop: '8px',
                            lineHeight: 1.6,
                          }}
                        >
                          {ref.content.slice(0, 200)}
                          {ref.content.length > 200 ? '...' : ''}
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: '12px', marginTop: '8px', flexWrap: 'wrap' }}>
                        {ref.externalUrl && (
                          <a
                            href={ref.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.72rem', color: 'var(--status-info)' }}
                          >
                            🔗 Source
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => toggleBookmark(ref.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', flexShrink: 0 }}
                      aria-label={ref.isBookmarked ? 'Remove bookmark' : 'Bookmark reference'}
                    >
                      {ref.isBookmarked ? '⭐' : '☆'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Legal Reference</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowAdd(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={handleAdd}>
              <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label required">Title</label>
                  <input
                    className="form-input"
                    value={form.title}
                    onChange={set('title')}
                    required
                    placeholder="e.g. Kesavananda Bharati vs. State of Kerala"
                  />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Type</label>
                    <select className="form-select" value={form.type} onChange={set('type')}>
                      {REF_TYPES.filter((t) => t !== 'ALL').map((t) => (
                        <option key={t} value={t}>
                          {t.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Citation</label>
                    <input
                      className="form-input"
                      value={form.citation}
                      onChange={set('citation')}
                      placeholder="Enter only a citation you have verified"
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Summary / Notes</label>
                  <textarea
                    className="form-textarea"
                    rows={4}
                    value={form.content}
                    onChange={set('content')}
                    placeholder="Key principles, ratio decidendi..."
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Source URL</label>
                  <input
                    type="url"
                    className="form-input"
                    value={form.url}
                    onChange={set('url')}
                    placeholder="https://..."
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Add to Library
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
