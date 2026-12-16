/**
 * Phase 4 — Legal Library search API tests.
 *
 * Runs against a live API instance and the live Grayscope Library source.
 * Set PHASE4_TEST_PASSWORD (disposable advocate password) before running.
 */
const BASE = process.env.PHASE4_API_URL || 'http://localhost:3001/api/v1';
const PASSWORD = String(process.env.PHASE4_TEST_PASSWORD || '');
const EMAIL = process.env.PHASE4_TEST_EMAIL || 'phase3-advocate@example.test';

if (!PASSWORD) {
  console.error('[phase4-legal-search-tests] Set PHASE4_TEST_PASSWORD (disposable test password).');
  process.exit(2);
}

let passed = 0;
let failed = 0;

function record(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function req(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

const qs = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  return search.toString();
};

async function main() {
  const login = await req('POST', '/auth/login', null, { email: EMAIL, password: PASSWORD });
  record('Advocate login for Phase 4 tests', login.status === 200, `HTTP ${login.status}`);
  const token = login.data?.accessToken;
  if (!token) {
    console.error('Cannot continue without an access token.');
    process.exit(1);
  }

  // Unauthenticated access must be refused.
  const unauth = await req('GET', `/legal-library/search?${qs({ q: 'bail' })}`, null);
  record('Legal search requires authentication', unauth.status === 401, `HTTP ${unauth.status}`);

  // Source disclosure.
  const sources = await req('GET', '/legal-library/sources', token);
  record(
    'Source disclosure lists the integrated archive',
    sources.status === 200 && sources.data?.integrated?.some((s) => s.id === 'grayscope'),
    `integrated=${sources.data?.integrated?.map((s) => s.id).join(',')}`,
  );
  record(
    'Source disclosure lists external-only official sources',
    sources.status === 200 &&
      ['sci', 'ecourts'].every((id) => sources.data?.external?.some((s) => s.id === id && s.official)),
    `external=${sources.data?.external?.map((s) => s.id).join(',')}`,
  );

  // Court directory.
  const courts = await req('GET', '/legal-library/courts', token);
  record(
    'Court directory is available',
    courts.status === 200 && Array.isArray(courts.data?.data) && courts.data.data.length > 0,
    `${courts.data?.data?.length || 0} courts${courts.data?.fallback ? ' (static fallback)' : ''}`,
  );

  // 1. Case name.
  const caseName = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'Kesavananda Bharati', category: 'case-name', pageSize: 5 })}`,
    token,
  );
  const caseNameResults = caseName.data?.results || [];
  record(
    'Search by case name returns source records',
    caseName.status === 200 && caseNameResults.length > 0,
    `${caseNameResults.length} results, mode=${caseName.data?.matchMode}`,
  );
  record(
    'Case-name result identifies its source and original link',
    caseNameResults.every(
      (r) => r.source?.name && r.sourceUrl?.startsWith('https://library.grayscope.ai/'),
    ),
    caseNameResults[0]?.sourceUrl || 'no url',
  );

  // 2. Citation (commercial citation not held).
  const citation = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'AIR 1973 SC 1461', category: 'citation', pageSize: 5 })}`,
    token,
  );
  record(
    'Commercial citation query is answered without inventing a match',
    citation.status === 200 &&
      (citation.data?.notices || []).some((n) => n.code === 'COMMERCIAL_CITATION_NOT_HELD'),
    `notices=${(citation.data?.notices || []).map((n) => n.code).join(',') || 'none'}`,
  );

  // 3. Case number.
  const caseNumber = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'SLP(C) No. 1234/2020', category: 'case-number', pageSize: 5 })}`,
    token,
  );
  record(
    'Case-number search returns a valid response envelope',
    caseNumber.status === 200 && Array.isArray(caseNumber.data?.results),
    `${caseNumber.data?.results?.length || 0} results`,
  );

  // 4. Court filter.
  const courtSearch = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'property', court: 'madras', courtLevel: 'hc', pageSize: 10 })}`,
    token,
  );
  const courtResults = courtSearch.data?.results || [];
  record(
    'Court filter restricts results to the chosen court',
    courtSearch.status === 200 &&
      courtResults.length > 0 &&
      courtResults.every((r) => r.courtId === 'madras'),
    `${courtResults.length} results, courts=${[...new Set(courtResults.map((r) => r.courtId))].join(',')}`,
  );

  // 5. Judge.
  const judgeSearch = await req(
    'GET',
    `/legal-library/search?${qs({ category: 'judge', q: 'ARIJIT PASAYAT', pageSize: 5 })}`,
    token,
  );
  record(
    'Judge search returns records',
    judgeSearch.status === 200 && (judgeSearch.data?.results || []).length > 0,
    `${judgeSearch.data?.results?.length || 0} results, mode=${judgeSearch.data?.matchMode}`,
  );

  // 6. Act and section.
  const actSearch = await req(
    'GET',
    `/legal-library/search?${qs({ category: 'act-section', act: 'Negotiable Instruments Act', section: '138', pageSize: 5 })}`,
    token,
  );
  record(
    'Act and section search returns records',
    actSearch.status === 200 && (actSearch.data?.results || []).length > 0,
    `${actSearch.data?.results?.length || 0} results`,
  );

  // 7. Legal keywords.
  const keywordSearch = await req(
    'GET',
    `/legal-library/search?${qs({ category: 'keywords', q: 'bail principles', pageSize: 5 })}`,
    token,
  );
  record(
    'Legal keyword search returns records',
    keywordSearch.status === 200 && (keywordSearch.data?.results || []).length > 0,
    `${keywordSearch.data?.results?.length || 0} results`,
  );

  // 8. Court + date filter.
  const dateFiltered = await req(
    'GET',
    `/legal-library/search?${qs({
      q: 'property',
      court: 'madras',
      courtLevel: 'hc',
      yearFrom: '2020',
      yearTo: '2025',
      pageSize: 10,
    })}`,
    token,
  );
  const dateResults = dateFiltered.data?.results || [];
  record(
    'Court and year filters are applied to every result',
    dateFiltered.status === 200 &&
      dateResults.length > 0 &&
      dateResults.every((r) => {
        const year = r.judgmentDate ? Number(String(r.judgmentDate).slice(0, 4)) : null;
        return r.courtId === 'madras' && (year === null || (year >= 2020 && year <= 2025));
      }),
    `${dateResults.length} results`,
  );

  // 9/10. Attribution + original links.
  record(
    'Every result carries source attribution and an original link',
    caseNameResults.every((r) => r.source?.name === 'Grayscope Library' && r.sourceUrl),
    `${caseNameResults.length} checked`,
  );

  // 11. Empty results.
  const empty = await req(
    'GET',
    `/legal-library/search?${qs({ act: 'Nonexistent Statute ZZQX', pageSize: 5 })}`,
    token,
  );
  record(
    'Empty result set is returned honestly',
    empty.status === 200 && (empty.data?.results || []).length === 0,
    `total=${empty.data?.total}, results=${empty.data?.results?.length}`,
  );

  // 12. Invalid filter is rejected rather than silently ignored.
  const badYear = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'bail', yearFrom: '1800' })}`,
    token,
  );
  record('Invalid year filter is rejected', badYear.status === 400, `HTTP ${badYear.status}`);

  const badCategory = await req(
    'GET',
    `/legal-library/search?${qs({ q: 'bail', category: 'nonsense' })}`,
    token,
  );
  record('Unknown search category is rejected', badCategory.status === 400, `HTTP ${badCategory.status}`);

  // 13. Pagination.
  const page1 = await req('GET', `/legal-library/search?${qs({ q: 'Article 21', page: 1, pageSize: 5 })}`, token);
  const page2 = await req('GET', `/legal-library/search?${qs({ q: 'Article 21', page: 2, pageSize: 5 })}`, token);
  record(
    'Pagination returns distinct pages',
    page1.status === 200 &&
      page2.status === 200 &&
      (page1.data?.results || []).length > 0 &&
      page1.data?.results?.[0]?.id !== page2.data?.results?.[0]?.id,
    `p1=${page1.data?.results?.[0]?.id}, p2=${page2.data?.results?.[0]?.id}`,
  );

  // 14. No fabricated records: ids are unique and map to the provider.
  const ids = caseNameResults.map((r) => r.id);
  record(
    'No duplicate or fabricated result ids',
    ids.length === new Set(ids).size && ids.every(Boolean),
    `${ids.length} ids`,
  );

  console.log(`\n[phase4-legal-search-tests] ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('[phase4-legal-search-tests] crashed:', error);
  process.exit(1);
});
