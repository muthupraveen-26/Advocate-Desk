import { BadGatewayException, BadRequestException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { RateLimitService } from '../rate-limit/rate-limit.service';

/**
 * Legal research search connector.
 *
 * Integrated source: Grayscope Library (https://library.grayscope.ai), a free,
 * anonymous, open archive of Indian court records. Its public API is used
 * server-side only. No scraping, no paywall bypass, no invented judgments or
 * citations. Every result keeps the provider's own URL and is labelled as a
 * third-party open archive.
 *
 * Commercial reporter citations (AIR, SCC, SCC OnLine, Manupatra) are not held
 * by this archive. When a query looks like one, the UI is told explicitly and
 * given legitimate external search links instead of a fabricated answer.
 */

const GRAYSCOPE_BASE = 'https://library.grayscope.ai';
const GRAYSCOPE_SEARCH = `${GRAYSCOPE_BASE}/api/v1/search`;
const GRAYSCOPE_CASES = `${GRAYSCOPE_BASE}/api/v1/cases`;
const GRAYSCOPE_COURTS = `${GRAYSCOPE_BASE}/api/v1/courts`;
const CACHE_TTL_MS = 5 * 60 * 1000;
const COURTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;

/** State -> Grayscope High Court corpus ids. Used only for filtering. */
const STATE_COURTS: Record<string, string[]> = {
  'andhra-pradesh': ['andhra-pradesh'],
  'arunachal-pradesh': ['gauhati'],
  assam: ['gauhati'],
  bihar: ['patna'],
  chhattisgarh: ['chhattisgarh'],
  delhi: ['delhi'],
  goa: ['bombay'],
  gujarat: ['gujarat'],
  haryana: ['punjab-and-haryana'],
  'himachal-pradesh': ['himachal-pradesh'],
  'jammu-and-kashmir': ['jammu-and-kashmir'],
  jharkhand: ['jharkhand'],
  karnataka: ['karnataka'],
  kerala: ['kerala'],
  'madhya-pradesh': ['madhya-pradesh'],
  maharashtra: ['bombay'],
  manipur: ['manipur'],
  meghalaya: ['meghalaya'],
  mizoram: ['gauhati'],
  nagaland: ['gauhati'],
  odisha: ['orissa'],
  puducherry: ['madras'],
  punjab: ['punjab-and-haryana'],
  rajasthan: ['rajasthan'],
  sikkim: ['sikkim'],
  'tamil-nadu': ['madras'],
  telangana: ['telangana'],
  tripura: ['tripura'],
  'uttar-pradesh': ['allahabad'],
  uttarakhand: ['uttarakhand'],
  'west-bengal': ['calcutta'],
};

const FALLBACK_COURTS = [
  { id: 'sc', name: 'Supreme Court of India', level: 'sc' },
  { id: 'madras', name: 'Madras High Court', level: 'hc' },
  { id: 'bombay', name: 'Bombay High Court', level: 'hc' },
  { id: 'delhi', name: 'Delhi High Court', level: 'hc' },
  { id: 'karnataka', name: 'Karnataka High Court', level: 'hc' },
  { id: 'kerala', name: 'Kerala High Court', level: 'hc' },
  { id: 'allahabad', name: 'Allahabad High Court', level: 'hc' },
  { id: 'calcutta', name: 'Calcutta High Court', level: 'hc' },
  { id: 'gujarat', name: 'Gujarat High Court', level: 'hc' },
  { id: 'punjab-and-haryana', name: 'Punjab and Haryana High Court', level: 'hc' },
  { id: 'rajasthan', name: 'Rajasthan High Court', level: 'hc' },
  { id: 'patna', name: 'Patna High Court', level: 'hc' },
  { id: 'telangana', name: 'Telangana High Court', level: 'hc' },
];

const EXTERNAL_SOURCES = [
  {
    id: 'sci',
    name: 'Supreme Court of India',
    type: 'official',
    official: true,
    url: 'https://www.sci.gov.in/',
    note: 'Official Supreme Court website. External search only; no public search API is integrated here.',
    searchUrl: (q: string) => `https://www.sci.gov.in/?s=${encodeURIComponent(q)}`,
  },
  {
    id: 'ecourts',
    name: 'eCourts Services (Government of India)',
    type: 'official',
    official: true,
    url: 'https://judgments.ecourts.gov.in/',
    note: 'Official eCourts judgment search portal. External search only; no public API is integrated here.',
    searchUrl: () => 'https://judgments.ecourts.gov.in/',
  },
  {
    id: 'indiankanoon',
    name: 'Indian Kanoon',
    type: 'third-party',
    official: false,
    url: 'https://indiankanoon.org/',
    note: 'Public legal search engine. External search link only; no scraping or paid API is used by default.',
    searchUrl: (q: string) => `https://indiankanoon.org/search/?formInput=${encodeURIComponent(q)}`,
  },
];

function cleanText(value: any): string {
  return String(value ?? '')
    .replace(/<<<|>>>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function asArray(value: any): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (value === undefined || value === null || value === '') return [];
  return [String(value)];
}

function isCommercialCitation(query: string): boolean {
  return /\b(AIR|SCC|SCC\s+OnLine|MANU)\b/i.test(query) && /\b(19|20)\d{2}\b/.test(query);
}

/**
 * Neutral / SCR citations can be resolved exactly by the source's /cases
 * endpoint. Commercial reporters (AIR, SCC, SCC OnLine, Manupatra) cannot and
 * are deliberately excluded so the caller is told they are not held.
 */
function isExactLookupCitation(query: string): boolean {
  const value = String(query || '').trim();
  if (!value || isCommercialCitation(value)) return false;
  if (/\b(19|20)\d{2}\s+INSC\s+\d+\b/i.test(value)) return true;
  if (/\b(19|20)\d{2}\s+[A-Z]{2,}\s+\d+\b/.test(value) && /\b(INSC|SCR|S\.C\.R)\b/i.test(value)) return true;
  if (/^\s*\[\s*(19|20)\d{2}\s*\]/.test(value) && /S\.?C\.?R\.?/i.test(value)) return true;
  return false;
}

/** A 16-character CNR (case number record) such as DLHC010299122024. */
function isCnrNumber(query: string): boolean {
  return /^[A-Z]{4}\d{12}$/i.test(String(query || '').trim());
}

/** Court names that can be recognised inside a natural-language query. */
const COURT_PHRASES: Array<{ id: string; level: string; pattern: RegExp }> = [
  { id: 'sc', level: 'sc', pattern: /\bsupreme\s+court(\s+of\s+india)?\b/i },
  { id: 'madras', level: 'hc', pattern: /\bmadras\s+high\s+court\b/i },
  { id: 'bombay', level: 'hc', pattern: /\bbombay\s+high\s+court\b/i },
  { id: 'delhi', level: 'hc', pattern: /\bdelhi\s+high\s+court\b/i },
  { id: 'calcutta', level: 'hc', pattern: /\bcalcutta\s+high\s+court\b/i },
  { id: 'karnataka', level: 'hc', pattern: /\bkarnataka\s+high\s+court\b/i },
  { id: 'kerala', level: 'hc', pattern: /\bkerala\s+high\s+court\b/i },
  { id: 'allahabad', level: 'hc', pattern: /\ballahabad\s+high\s+court\b/i },
  { id: 'gujarat', level: 'hc', pattern: /\bgujarat\s+high\s+court\b/i },
  { id: 'punjab-and-haryana', level: 'hc', pattern: /\bpunjab\s+and\s+haryana\s+high\s+court\b/i },
  { id: 'rajasthan', level: 'hc', pattern: /\brajasthan\s+high\s+court\b/i },
  { id: 'patna', level: 'hc', pattern: /\bpatna\s+high\s+court\b/i },
  { id: 'telangana', level: 'hc', pattern: /\btelangana\s+high\s+court\b/i },
  { id: 'andhra-pradesh', level: 'hc', pattern: /\bandhra\s+pradesh\s+high\s+court\b/i },
  { id: 'orissa', level: 'hc', pattern: /\b(orissa|odisha)\s+high\s+court\b/i },
  { id: 'madhya-pradesh', level: 'hc', pattern: /\bmadhya\s+pradesh\s+high\s+court\b/i },
  { id: 'chhattisgarh', level: 'hc', pattern: /\bchhattisgarh\s+high\s+court\b/i },
  { id: 'himachal-pradesh', level: 'hc', pattern: /\bhimachal\s+pradesh\s+high\s+court\b/i },
  { id: 'jammu-and-kashmir', level: 'hc', pattern: /\bjammu\s+(and|&)\s+kashmir\s+high\s+court\b/i },
  { id: 'jharkhand', level: 'hc', pattern: /\bjharkhand\s+high\s+court\b/i },
  { id: 'gauhati', level: 'hc', pattern: /\bgauhati\s+high\s+court\b/i },
  { id: 'uttarakhand', level: 'hc', pattern: /\buttarakhand\s+high\s+court\b/i },
  { id: 'sikkim', level: 'hc', pattern: /\bsikkim\s+high\s+court\b/i },
  { id: 'tripura', level: 'hc', pattern: /\btripura\s+high\s+court\b/i },
  { id: 'manipur', level: 'hc', pattern: /\bmanipur\s+high\s+court\b/i },
  { id: 'meghalaya', level: 'hc', pattern: /\bmeghalaya\s+high\s+court\b/i },
];

/**
 * Interpret common practical queries such as "Supreme Court judgments on
 * Article 21". Only phrases that name a court are removed from the free-text
 * part; the advocate's other words are passed through unchanged.
 */
function interpretQuery(query: string) {
  let text = String(query || '').trim();
  let court = '';
  let courtLevel = '';
  if (text) {
    for (const entry of COURT_PHRASES) {
      if (entry.pattern.test(text)) {
        court = entry.id;
        courtLevel = entry.level;
        text = text.replace(entry.pattern, ' ');
        break;
      }
    }
  }
  text = text
    .replace(/\b(judgments?|judgement|orders?|cases?)\s+(on|about|relating to|regarding)\b/gi, ' ')
    .replace(/\b(on|about|relating to|regarding)\b\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { query: text, court, courtLevel };
}


function citationAvailable(result: any): boolean {
  return Boolean(result?.neutral_citation || result?.scr_citation);
}

@Injectable()
export class LegalSearchService {
  private readonly logger = new Logger(LegalSearchService.name);
  private readonly cache = new Map<string, { expiresAt: number; value: any }>();
  private courtsCache: { expiresAt: number; value: any } | null = null;

  constructor(private readonly rateLimit: RateLimitService) {}

  private async fetchJson(url: string, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'AdvocateDesk/1.0 (legal research; server-side)',
        },
        signal: controller.signal,
      });
      const text = await response.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      if (!response.ok || !body) {
        const message = body?.error || `Source returned HTTP ${response.status}`;
        const code = body?.code || 'SOURCE_ERROR';
        throw new BadGatewayException({ message, code, source: 'Grayscope Library' });
      }
      if (body.success === false) {
        throw new BadGatewayException({
          message: body.error || 'The legal source could not complete this search.',
          code: body.code || 'SOURCE_ERROR',
          source: 'Grayscope Library',
        });
      }
      return body;
    } catch (error: any) {
      if (error instanceof BadGatewayException) throw error;
      const aborted = error?.name === 'AbortError';
      throw new BadGatewayException({
        message: aborted
          ? 'The legal source did not respond in time. Please retry.'
          : 'The legal source is temporarily unavailable. Please retry.',
        code: aborted ? 'SOURCE_TIMEOUT' : 'SOURCE_UNAVAILABLE',
        source: 'Grayscope Library',
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private cacheKey(params: any) {
    return JSON.stringify(params);
  }
  /**
   * Exact lookup by neutral citation, SCR citation or CNR. The source returns
   * `held: true` only when the identifier actually exists, so this is real
   * verification rather than a full-text guess. Commercial citations are never
   * sent here (see isExactLookupCitation).
   */
  private async lookupIdentifier(value: string): Promise<any[] | null> {
    const key = `exact:${value.toLowerCase()}`;
    const cached = this.readCache(key);
    if (cached) return cached;
    try {
      const url = new URL(GRAYSCOPE_CASES);
      if (isCnrNumber(value)) url.searchParams.set('cnr', value.toUpperCase());
      else url.searchParams.set('citation', value);
      const body = await this.fetchJson(url.toString());
      const cases = Array.isArray(body?.data?.cases) ? body.data.cases : [];
      if (body?.data?.held === false || cases.length === 0) {
        this.writeCache(key, [], 60 * 1000);
        return [];
      }
      this.writeCache(key, cases);
      return cases;
    } catch (error: any) {
      // A 400 for a non-held identifier means "no exact match"; any other
      // source failure is surfaced so the advocate does not mistake it for
      // an empty result.
      const status = error?.getStatus?.() ?? error?.status;
      if (status === 400) {
        this.writeCache(key, [], 60 * 1000);
        return [];
      }
      throw error;
    }
  }

  private mapExactCase(row: any, query: string) {
    const courtName =
      row?.level === 'sc'
        ? 'Supreme Court of India'
        : cleanText(row?.court?.name || row?.court_name || row?.court || 'Court not stated');
    const mapped = this.mapResult(
      {
        ...row,
        court: row?.court?.id || row?.court || null,
        court_name: courtName,
        coram: row?.coram || [],
        snippet: null,
      },
      query,
    );
    return {
      ...mapped,
      exactMatch: true,
      matchKind: isCnrNumber(query) ? 'cnr' : 'citation',
    };
  }

  private readCache(key: string) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private writeCache(key: string, value: any, ttl = CACHE_TTL_MS) {
    if (this.cache.size > 200) {
      const now = Date.now();
      for (const [k, v] of this.cache) if (v.expiresAt <= now) this.cache.delete(k);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
    }
    this.cache.set(key, { expiresAt: Date.now() + ttl, value });
  }

  async courts() {
    if (this.courtsCache && this.courtsCache.expiresAt > Date.now()) {
      return this.courtsCache.value;
    }
    try {
      const body = await this.fetchJson(GRAYSCOPE_COURTS, 10_000);
      const rows = Array.isArray(body?.data?.courts) ? body.data.courts : [];
      const courts = rows
        .map((row: any) => ({
          id: String(row?.court?.id || ''),
          name: cleanText(row?.court?.name || ''),
          level: String(row?.level || ''),
          cases: Number(row?.cases || 0),
          years: row?.years || null,
        }))
        .filter((row: any) => row.id && row.name);
      const value = {
        data: courts,
        fallback: false,
        source: 'Grayscope Library',
        updatedAt: new Date().toISOString(),
      };
      this.courtsCache = { expiresAt: Date.now() + COURTS_CACHE_TTL_MS, value };
      return value;
    } catch (error: any) {
      this.logger.warn(`Court directory unavailable: ${error?.message || error}`);
      const value = {
        data: FALLBACK_COURTS,
        fallback: true,
        source: 'Grayscope Library',
        warning: 'Live court directory is unavailable; showing a limited static list. Searches still use the live source.',
        updatedAt: new Date().toISOString(),
      };
      // Short cache so a transient failure is retried soon.
      this.courtsCache = { expiresAt: Date.now() + 60 * 1000, value };
      return value;
    }
  }

  sources() {
    return {
      integrated: [
        {
          id: 'grayscope',
          name: 'Grayscope Library',
          type: 'third-party open archive',
          official: false,
          url: GRAYSCOPE_BASE,
          access: 'anonymous public API',
          coverage:
            'Supreme Court full text and High Court / District Court records. Neutral and SCR citations where held; commercial AIR/SCC citations are not held.',
          disclosed: true,
        },
      ],
      external: EXTERNAL_SOURCES.map((source) => ({
        id: source.id,
        name: source.name,
        type: source.type,
        official: source.official,
        url: source.url,
        note: source.note,
      })),
      disclaimer:
        'Results link to the provider that supplied them. Official court copies are distinguished from third-party archives. No judgment, citation or URL is generated by Advocate Desk.',
    };
  }

  async search(advocateId: string, params: any = {}) {
    const limit = await this.rateLimit.consume(`legal-search:${advocateId}`, 40, 60);
    if (!limit.allowed) {
      throw new HttpException(
        'Too many legal searches. Please wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const category = String(params.category || 'all').toLowerCase();
    const allowedCategories = new Set([
      'all',
      'case-name',
      'citation',
      'case-number',
      'court',
      'judge',
      'act-section',
      'keywords',
    ]);
    if (!allowedCategories.has(category)) {
      throw new BadRequestException('Unknown search category.');
    }

    const query = String(params.q || params.query || '')
      .trim()
      .slice(0, 500);
    let court = String(params.court || '').trim().toLowerCase();
    let courtLevel = String(params.courtLevel || '').trim().toLowerCase();
    let state = String(params.state || '').trim().toLowerCase();
    const judgeFilter = String(params.judge || '').trim().slice(0, 200);
    const caseType = String(params.caseType || '').trim().slice(0, 60);
    let act = String(params.act || '').trim().slice(0, 300);
    let section = String(params.section || '').trim().slice(0, 40);
    const sort = ['relevance', 'newest', 'oldest'].includes(String(params.sort || ''))
      ? String(params.sort)
      : 'relevance';
    const citationFilter = ['available', 'unavailable'].includes(String(params.citation || ''))
      ? String(params.citation)
      : '';
    const page = Math.min(1000, Math.max(1, Number(params.page) || 1));
    const pageSize = Math.min(25, Math.max(1, Number(params.pageSize || params.limit) || 10));

    const yearFromRaw = String(params.yearFrom || '').trim();
    const yearToRaw = String(params.yearTo || '').trim();
    const dateFrom = String(params.dateFrom || '').trim();
    const dateTo = String(params.dateTo || '').trim();
    const yearFrom = Number(yearFromRaw || (dateFrom ? dateFrom.slice(0, 4) : 0)) || 0;
    const yearTo = Number(yearToRaw || (dateTo ? dateTo.slice(0, 4) : 0)) || 0;
    if (yearFrom && (yearFrom < 1950 || yearFrom > 2100)) {
      throw new BadRequestException('yearFrom must be between 1950 and 2100.');
    }
    if (yearTo && (yearTo < 1950 || yearTo > 2100)) {
      throw new BadRequestException('yearTo must be between 1950 and 2100.');
    }
    if (yearFrom && yearTo && yearFrom > yearTo) {
      throw new BadRequestException('yearFrom cannot be after yearTo.');
    }

    // Practical natural-language queries: recognise a named court only when the
    // advocate has not already chosen a court filter, then keep their remaining
    // words as the search term.
    let effectiveQuery = query;
    const notices: Array<{ code: string; message: string }> = [];
    if (
      query &&
      !court &&
      !courtLevel &&
      !state &&
      category !== 'citation' &&
      category !== 'case-number'
    ) {
      const interpreted = interpretQuery(query);
      if (interpreted.court) {
        court = interpreted.court;
        courtLevel = interpreted.courtLevel;
        effectiveQuery = interpreted.query || query;
        notices.push({
          code: 'QUERY_INTERPRETED',
          message: `The query named a court, so results were restricted to ${interpreted.courtLevel === 'sc' ? 'the Supreme Court of India' : 'that High Court'}. The remaining words were used as the search term.`,
        });
      }
    }

    // Act & section category: when the advocate fills the Act/Section fields
    // instead of the free-text box, use those values so the source can apply
    // its structured filters (the free-text box remains the primary query).
    if (category === 'act-section' && !effectiveQuery) {
      effectiveQuery = [act, section].filter(Boolean).join(' ');
    }

    const startedAt = Date.now();

    // Exact identifier resolution comes before full-text search. Only neutral /
    // SCR citations and CNRs are eligible; commercial reporters are excluded.
    const citationLookup = (category === 'citation' || category === 'all') && isExactLookupCitation(query);
    const cnrLookup = (category === 'case-number' || category === 'all') && isCnrNumber(query);
    if ((citationLookup || cnrLookup) && !court && !state && !judgeFilter) {
      const cases = await this.lookupIdentifier(query);
      if (cases && cases.length) {
        const mapped = cases.map((row: any) => this.mapExactCase(row, query));
        return {
          query,
          category,
          page: 1,
          pageSize: mapped.length,
          returned: mapped.length,
          total: mapped.length,
          totalIsPageOnly: false,
          matchMode: cnrLookup ? 'cnr_exact' : 'citation_exact',
          tookMs: Date.now() - startedAt,
          cached: false,
          results: mapped,
          facets: null,
          notices: [
            {
              code: cnrLookup ? 'CNR_EXACT_MATCH' : 'CITATION_EXACT_MATCH',
              message: cnrLookup
                ? 'Exact CNR lookup from the integrated archive. Open the source record to verify the judgment.'
                : 'Exact citation lookup from the integrated archive. The citation was found in the source record; it is not generated by Advocate Desk.',
            },
          ],
          sourceStatus: {
            id: 'grayscope',
            name: 'Grayscope Library',
            type: 'third-party open archive',
            official: false,
            status: 'reachable',
            url: GRAYSCOPE_BASE,
            queriedAt: new Date().toISOString(),
          },
          externalLinks: this.externalLinks(query),
          filters: {
            court: court || null,
            courtLevel: courtLevel || null,
            state: state || null,
            judge: judgeFilter || null,
            caseType: caseType || null,
            act: act || null,
            section: section || null,
            yearFrom: yearFrom || null,
            yearTo: yearTo || null,
            citation: citationFilter || null,
            sort,
          },
        };
      }
      if (citationLookup) {
        notices.push({
          code: 'CITATION_NOT_FOUND_EXACTLY',
          message:
            'This neutral/SCR citation was not found by the archive’s exact lookup. The results below are full-text matches only — verify the citation on the source record before relying on it.',
        });
      }
    }

    if (!effectiveQuery && !court && !state && !judgeFilter && !act && !section && !caseType) {
      throw new BadRequestException('Enter a search term or choose a filter.');
    }

    const apiQuery: any = {
      q: effectiveQuery || '',
      page,
      pageSize,
      court,
      courtLevel,
      state,
      judge: judgeFilter || (category === 'judge' && query ? query : ''),
      caseType,
      act,
      section,
      sort,
      citation: citationFilter,
      yearFrom: yearFrom || null,
      yearTo: yearTo || null,
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
    };

    const key = this.cacheKey(apiQuery);
    const cached = this.readCache(key);
    if (cached) return { ...cached, cached: true };

    // Judgment-date filtering is applied after retrieval because the source's
    // own year range uses its `year` column (the case year), which can differ
    // from the decision date by a year or more.
    const dateFilterActive = Boolean(dateFrom || dateTo || yearFrom || yearTo);
    const postFilterActive = Boolean(citationFilter) || dateFilterActive;

    const url = new URL(GRAYSCOPE_SEARCH);
    if (apiQuery.q) url.searchParams.set('q', String(apiQuery.q).slice(0, 500));
    // The Supreme Court is a `level`, not a court id: sending
    // court=sc&level=hc (the previous behaviour) returned zero results. Only
    // High Court / District Court searches take a `court` parameter.
    const levelFilter =
      apiQuery.courtLevel === 'sc' || apiQuery.court === 'sc'
        ? 'sc'
        : apiQuery.courtLevel === 'dc'
          ? 'dc'
          : apiQuery.court || apiQuery.state || apiQuery.courtLevel
            ? 'hc'
            : '';
    if (levelFilter === 'sc') {
      url.searchParams.set('level', 'sc');
    } else if (apiQuery.court) {
      url.searchParams.set('court', apiQuery.court);
      // Grayscope requires an explicit level whenever a court filter is used.
      url.searchParams.set('level', levelFilter);
    } else if (apiQuery.state) {
      const courtIds = STATE_COURTS[apiQuery.state] || [];
      for (const id of courtIds) url.searchParams.append('court', id);
      if (courtIds.length) url.searchParams.set('level', levelFilter);
    } else if (apiQuery.courtLevel === 'dc') {
      url.searchParams.set('level', 'dc');
    }
    if (apiQuery.judge) url.searchParams.append('judge', apiQuery.judge);
    if (apiQuery.caseType) url.searchParams.set('case_type', apiQuery.caseType);
    if (apiQuery.act) url.searchParams.append('act', apiQuery.act);
    if (apiQuery.section) url.searchParams.append('section', apiQuery.section);
    if (!dateFilterActive) {
      if (yearFrom) url.searchParams.set('year_from', String(yearFrom));
      if (yearTo) url.searchParams.set('year_to', String(yearTo));
    } else if (yearFrom || yearTo) {
      // The source's year range is the case/filing year, which can be several
      // years before the decision date. Widen the coarse net, then apply the
      // advocate's judgment-year filter exactly after retrieval.
      if (yearFrom) url.searchParams.set('year_from', String(Math.max(1950, yearFrom - 3)));
      if (yearTo) url.searchParams.set('year_to', String(Math.min(2100, yearTo + 3)));
    }
    // The source rejects `sort` for High Court / District Court corpora
    // ("lower-court matches are not ranked"), so only send it when unlevelled.
    if (apiQuery.sort && !levelFilter) url.searchParams.set('sort', apiQuery.sort);
    url.searchParams.set('page', String(page));
    // Fetch a wider page when a post-retrieval filter is requested so the
    // returned page is genuinely filtered rather than silently partially so.
    url.searchParams.set('page_size', String(postFilterActive ? Math.min(50, pageSize * 5) : pageSize));

    const body = await this.fetchJson(url.toString());
    const data = body?.data || {};
    let results = Array.isArray(data.results) ? data.results.slice() : [];
    if (Array.isArray(data.lower_court_matches)) {
      // Only include lower-court matches when no court/level filter was asked
      // for; otherwise they would violate the filter the advocate chose.
      if (!apiQuery.court && !apiQuery.state && !apiQuery.courtLevel) {
        const seen = new Set(results.map((row: any) => row.id));
        for (const row of data.lower_court_matches) {
          if (!seen.has(row.id)) results.push(row);
        }
      }
    }
    if (citationFilter) {
      results = results.filter((row: any) =>
        citationFilter === 'available' ? citationAvailable(row) : !citationAvailable(row),
      );
    }
    if (dateFilterActive) {
      results = results.filter((row: any) => {
        const decided = String(row?.decided || '');
        if (!decided) return false;
        if (dateFrom && decided < dateFrom) return false;
        if (dateTo && decided > dateTo) return false;
        const decidedYear = Number(decided.slice(0, 4)) || 0;
        if (yearFrom && decidedYear < yearFrom) return false;
        if (yearTo && decidedYear > yearTo) return false;
        return true;
      });
    }
    // The wider fetch is only to survive the post-filter, so return at most the
    // requested page size even when the source sent more rows.
    results = results.slice(0, pageSize);

    if (isCommercialCitation(query)) {
      notices.push({
        code: 'COMMERCIAL_CITATION_NOT_HELD',
        message:
          'The integrated open archive does not hold commercial reporter citations (AIR, SCC, SCC OnLine, Manupatra). No citation match is being invented. Use the external source links to search the reporter or an official copy.',
      });
    }
    if (citationFilter) {
      notices.push({
        code: 'CITATION_FILTER_LOCAL',
        message:
          'Citation availability is filtered after retrieval because the source does not expose it as a query parameter. The total shown is the number of matching rows on this retrieved page.',
      });
    }
    if (dateFilterActive) {
      notices.push({
        code: 'DATE_FILTER_LOCAL',
        message:
          'Year and judgment-date filters are applied to the decision date after retrieval, because the source applies its own year range to the case/filing year. The total shown is the number of matching rows on this retrieved page.',
      });
    }
    if (data.match_mode === 'fulltext' && category === 'citation') {
      notices.push({
        code: 'FULL_TEXT_NOT_EXACT_CITATION',
        message:
          'These are full-text matches, not proof that the citation exists. Open the source record to verify the citation before relying on it.',
      });
    }

    const mapped = results.map((row: any) => this.mapResult(row, query));
    const value = {
      query,
      category,
      page,
      pageSize,
      returned: mapped.length,
      total: postFilterActive ? mapped.length : Number(data.total || 0),
      totalIsPageOnly: postFilterActive,
      matchMode: data.match_mode || 'unknown',
      tookMs: Date.now() - startedAt,
      cached: false,
      results: mapped,
      facets: data.facets || null,
      notices,
      sourceStatus: {
        id: 'grayscope',
        name: 'Grayscope Library',
        type: 'third-party open archive',
        official: false,
        status: 'reachable',
        url: GRAYSCOPE_BASE,
        queriedAt: new Date().toISOString(),
      },
      externalLinks: this.externalLinks(query || [act, section].filter(Boolean).join(' ')),
      filters: {
        court: court || null,
        courtLevel: courtLevel || null,
        state: state || null,
        judge: judgeFilter || null,
        caseType: caseType || null,
        act: act || null,
        section: section || null,
        yearFrom: yearFrom || null,
        yearTo: yearTo || null,
        citation: citationFilter || null,
        sort,
      },
    };
    this.writeCache(key, value);
    return value;
  }

  private mapResult(row: any, query: string) {
    const neutral = row?.neutral_citation ? cleanText(row.neutral_citation) : null;
    const scr = row?.scr_citation ? cleanText(row.scr_citation) : null;
    const citation = neutral || scr || null;
    const courtName =
      row?.level === 'sc'
        ? 'Supreme Court of India'
        : cleanText(row?.court_name || row?.court || 'Court not stated');
    const judges = Array.isArray(row?.coram) ? row.coram.map((name: any) => cleanText(name)).filter(Boolean) : [];
    const snippetText = row?.snippet?.text ? cleanText(row.snippet.text) : '';
    return {
      id: String(row?.id || ''),
      title: cleanText(row?.title || 'Untitled case record'),
      level: String(row?.level || ''),
      courtName,
      courtId: row?.court ? String(row.court) : null,
      citation,
      neutralCitation: neutral,
      scrCitation: scr,
      citationAvailable: Boolean(citation),
      caseNumber: row?.case_number ? cleanText(row.case_number) : null,
      caseType: row?.case_type ? cleanText(row.case_type) : null,
      judgmentDate: row?.decided || null,
      year: row?.year ?? null,
      judges,
      benchSize: row?.bench_size ?? null,
      snippet: snippetText || null,
      snippetField: row?.snippet?.field || null,
      snippetLabel:
        row?.snippet?.field === 'headnote'
          ? 'Source snippet (headnote)'
          : row?.snippet?.field === 'title'
            ? 'Source snippet (case title)'
            : snippetText
              ? 'Source snippet'
              : null,
      approximate: Boolean(row?.approximate),
      source: {
        id: 'grayscope',
        name: 'Grayscope Library',
        type: 'third-party open archive',
        official: false,
        url: GRAYSCOPE_BASE,
      },
      sourceUrl: row?.url || null,
      pdfUrl: row?.pdf_url || null,
      accessAvailability: row?.pdf_url ? 'PDF available from source archive' : row?.url ? 'Source case page available' : 'No access link supplied by source',
      officialLinks: this.officialLinks(row, query),
    };
  }

  private officialLinks(row: any, query: string) {
    const title = cleanText(row?.title || '');
    const links: Array<{ id: string; name: string; official: boolean; url: string; note: string }> = [];
    if (row?.level === 'sc') {
      links.push({
        id: 'sci',
        name: 'Supreme Court of India',
        official: true,
        url: `https://www.sci.gov.in/?s=${encodeURIComponent(title || query)}`,
        note: 'Official court website search. Match the case title before relying on a copy.',
      });
    } else {
      links.push({
        id: 'ecourts',
        name: 'eCourts Services',
        official: true,
        url: 'https://judgments.ecourts.gov.in/',
        note: 'Official eCourts judgment portal. Search by party name or case number.',
      });
    }
    links.push({
      id: 'indiankanoon',
      name: 'Indian Kanoon',
      official: false,
      url: `https://indiankanoon.org/search/?formInput=${encodeURIComponent(title || query)}`,
      note: 'Third-party public search engine. Verify against an official copy.',
    });
    return links;
  }

  private externalLinks(query: string) {
    return EXTERNAL_SOURCES.map((source) => ({
      id: source.id,
      name: source.name,
      type: source.type,
      official: source.official,
      url: source.searchUrl(query),
      note: source.note,
    }));
  }
}
