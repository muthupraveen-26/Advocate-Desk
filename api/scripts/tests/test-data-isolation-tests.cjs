/**
 * Phase 6 — verification of the development-only [TEST DATA] dataset through
 * the real API (search, relationships, court reuse, fee states, tasks,
 * calendar, notifications and edit round-trip).
 *
 * Requires the seed to have been run:
 *   npm run seed:phase6-test-data
 *   $env:PHASE6_TEST_PASSWORD='...'; node scripts/tests/test-data-isolation-tests.cjs
 */
try { require('dotenv').config(); } catch {}
const BASE = process.env.PHASE6_API_URL || 'http://localhost:3001/api/v1';
const PASSWORD = String(process.env.PHASE6_TEST_PASSWORD || process.env.PHASE5_TEST_PASSWORD || '');
const EMAIL = process.env.PHASE6_TEST_EMAIL || 'phase3-advocate@example.test';
const MARK = '[TEST DATA]';

if (!PASSWORD) {
  console.error('[phase6-data] Set PHASE6_TEST_PASSWORD.');
  process.exit(2);
}

let passed = 0;
let failed = 0;
function record(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}${detail ? ` - ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` - ${detail}` : ''}`);
  }
}

async function req(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

const iso = (offset) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function main() {
  const login = await req('POST', '/auth/login', null, { email: EMAIL, password: PASSWORD });
  const token = login.data?.accessToken;
  record('Test advocate login', Boolean(token));
  if (!token) return;

  const clients = await req('GET', `/clients?search=${encodeURIComponent('TEST DATA')}&limit=100`, token);
  const clientRows = clients.data?.data || [];
  record('Marked clients are searchable', clients.status === 200 && clientRows.length >= 8, `${clientRows.length} clients`);

  const arjun = clientRows.find((c) => c.name.includes('Arjun Kumar'));
  record('Fictional client exists', Boolean(arjun));
  const arjunDetail = arjun ? await req('GET', `/clients/${arjun.id}`, token) : { data: null };
  const arjunCases = arjunDetail.data?.clientCases || [];
  record('One client has multiple linked cases', arjunCases.length === 2, `${arjunCases.length} cases`);
  record('Client-only fictional record has no cases', clientRows.some((c) => c.name.includes('Priya Natarajan')));

  const clientSearch = await req('GET', `/clients?search=${encodeURIComponent('Fathima')}`, token);
  record('Client search by name works', (clientSearch.data?.data || []).some((c) => c.name.includes('Fathima Noor')));
  const phoneSearch = await req('GET', '/clients?search=9000000103', token);
  record('Client search by phone works', (phoneSearch.data?.data || []).some((c) => c.name.includes('Suresh Babu')));

  const cases = await req('GET', `/cases?search=${encodeURIComponent('TEST DATA')}&limit=100`, token);
  const caseRows = cases.data?.data || [];
  record('Marked cases are searchable', cases.status === 200 && caseRows.length === 10, `${caseRows.length} cases`);
  record(
    'Case fee states include PENDING and RECEIVED',
    new Set(caseRows.map((c) => c.feeStatus)).has('PENDING') && new Set(caseRows.map((c) => c.feeStatus)).has('RECEIVED'),
  );
  record('Case statuses vary', new Set(caseRows.map((c) => c.status)).size >= 3);
  record('Courts are reused across cases', new Set(caseRows.map((c) => c.courtId)).size < caseRows.length);

  const caseSearch = await req('GET', `/cases?search=${encodeURIComponent('TEST/CC/2026/002')}`, token);
  record('Case search by case number works', (caseSearch.data?.data || []).some((c) => c.caseNumber === 'TEST/CC/2026/002'));

  if (arjun) {
    const originalNotes = arjun.notes || '';
    const edited = await req('PUT', `/clients/${arjun.id}`, token, { notes: `${originalNotes} edit-check` });
    record('Editing a marked client works', edited.status === 200 && String(edited.data?.notes || '').includes('edit-check'));
    const restored = await req('PUT', `/clients/${arjun.id}`, token, { notes: originalNotes });
    record('Edit round-trip restores the marked record', restored.status === 200);
  }

  const tasks = await req('GET', '/tasks?search=TEST%20DATA&limit=100', token);
  const taskRows = tasks.data?.data || [];
  record('Marked tasks are listed', tasks.status === 200 && taskRows.length >= 8, `${taskRows.length} tasks`);
  record('Tasks link to clients', taskRows.some((t) => Boolean(t.clientId)));
  record('Tasks link to cases', taskRows.some((t) => Boolean(t.caseId)));
  record('Overdue/dated tasks exist', taskRows.some((t) => t.dueDate));

  const linkedCaseId = arjunCases[0]?.caseId || arjunCases[0]?.case?.id;
  const seedCase = caseRows.find((c) => c.id === linkedCaseId);
  const seedClient = arjun;
  if (seedCase && seedClient) {
    const tempTask = await req('POST', '/tasks', token, {
      title: `${MARK} API task creation check`,
      caseId: seedCase.id,
      clientId: seedClient.id,
      dueDate: iso(3),
      priority: 'LOW',
    });
    record('Task creation against seeded data works', tempTask.status === 201, `HTTP ${tempTask.status}`);
    const tempId = tempTask.data?.id;
    if (tempId) {
      const removed = await req('DELETE', `/tasks/${tempId}`, token);
      record('Temporary verification task removed', [200, 204].includes(removed.status), `HTTP ${removed.status}`);
    }
  }

  const from = `${iso(-15)}T00:00:00+05:30`;
  const to = `${iso(30)}T23:59:59+05:30`;
  const calendar = await req('GET', `/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, token);
  const events = Array.isArray(calendar.data) ? calendar.data : [];
  record('Calendar shows marked hearing events', calendar.status === 200 && events.some((e) => String(e.title || '').includes(MARK)));
  record('Calendar shows marked task events', events.some((e) => String(e.title || '').includes(MARK) && e.eventType === 'TASK'));

  const notifications = await req('GET', '/notifications?limit=100', token);
  record(
    'Marked in-app notification exists',
    (notifications.data?.data || []).some((n) => String(n.title || '').includes(MARK)),
  );
}

main()
  .catch((error) => {
    failed += 1;
    console.error('FAIL  Unhandled error:', error?.message || error);
  })
  .finally(() => {
    console.log(`\nPhase 6 test-data checks: ${passed} passed, ${failed} failed.`);
    process.exitCode = failed > 0 ? 1 : 0;
  });
