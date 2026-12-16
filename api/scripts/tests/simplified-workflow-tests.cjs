/**
 * Phase 5 — clients, cases, courts, fee status, tasks, calendar, reminders,
 * notifications, ownership and timezone tests.
 *
 * Runs against a live API instance. Set PHASE5_TEST_PASSWORD (or reuse
 * PHASE4_TEST_PASSWORD) for the disposable phase3 advocate account.
 *
 * Usage (from api/):
 *   $env:PHASE5_TEST_PASSWORD='...'; node scripts/tests/simplified-workflow-tests.cjs
 */
try { require('dotenv').config(); } catch {}
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./prisma/dev.db';

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const BASE = process.env.PHASE5_API_URL || 'http://localhost:3001/api/v1';
const PASSWORD = String(process.env.PHASE5_TEST_PASSWORD || process.env.PHASE4_TEST_PASSWORD || '');
const EMAIL = process.env.PHASE5_TEST_EMAIL || 'phase3-advocate@example.test';
const RUN = `p5-${Date.now()}`;

if (!PASSWORD) {
  console.error('[phase5] Set PHASE5_TEST_PASSWORD (disposable test password).');
  process.exit(2);
}

let passed = 0;
let failed = 0;
function record(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs, intervalMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
}

const isoDate = (offsetDays = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

/** The Asia/Kolkata calendar date of a stored timestamp (YYYY-MM-DD). */
const practiceKey = (value) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

async function login(email, password) {
  const res = await req('POST', '/auth/login', null, { email, password });
  return res.data?.accessToken || null;
}

async function main() {
  // ── Authentication ────────────────────────────────────────
  const token = await login(EMAIL, PASSWORD);
  record('Advocate login', Boolean(token));
  if (!token) return;

  const otherEmail = `${RUN}-other@example.test`;
  const registered = await req('POST', '/auth/register', null, {
    name: 'Phase 5 Isolation Advocate',
    email: otherEmail,
    phone: '9000000001',
    password: 'IsolationTest!2026',
  });
  record('Second advocate created for ownership tests', registered.status === 201, `HTTP ${registered.status}`);
  const otherToken = await login(otherEmail, 'IsolationTest!2026');

  const unauthClients = await req('GET', '/clients', null);
  record('Clients require authentication', unauthClients.status === 401, `HTTP ${unauthClients.status}`);

  // ── Clients ───────────────────────────────────────────────
  const clientRes = await req('POST', '/clients', token, {
    name: `${RUN} Rajan Kumar`,
    phone: '9876500001',
  });
  const client = clientRes.data;
  record('Create client with name + mobile only', clientRes.status === 201 && client?.id, `HTTP ${clientRes.status}`);
  record('New client fee status defaults to PENDING', client?.feeStatus === 'PENDING', client?.feeStatus);
  record('Client saves without any case', Array.isArray(client?.clientCases) || clientRes.status === 201);

  const emptyClient = await req('GET', `/clients/${client.id}`, token);
  record('Client detail shows no cases yet', emptyClient.status === 200 && (emptyClient.data.clientCases || []).length === 0);

  const edited = await req('PUT', `/clients/${client.id}`, token, {
    email: 'rajan@example.test', notes: 'Prefers Tamil',
  });
  record('Edit client details', edited.status === 200 && edited.data.email === 'rajan@example.test', `HTTP ${edited.status}`);

  const byName = await req('GET', `/clients?search=${encodeURIComponent('Rajan Kumar')}`, token);
  record('Search client by name', (byName.data?.data || []).some((c) => c.id === client.id));

  const byPhone = await req('GET', '/clients?search=9876500001', token);
  record('Search client by mobile', (byPhone.data?.data || []).some((c) => c.id === client.id));

  const foreignClient = await req('GET', `/clients/${client.id}`, otherToken);
  record('Other advocate cannot read the client', foreignClient.status === 404, `HTTP ${foreignClient.status}`);

  // ── Courts ────────────────────────────────────────────────
  let cats = await req('GET', '/courts/categories', token);
  if (!cats.data?.length) {
    await req('POST', '/courts/categories/seed-defaults', token);
    cats = await req('GET', '/courts/categories', token);
  }
  const category = cats.data?.[0];
  record('Court categories available', Boolean(category), category?.name);

  const courtPayload = {
    categoryId: category.id,
    name: `${RUN} District Court`,
    location: 'Chennai',
    state: 'Tamil Nadu',
  };
  const court1Res = await req('POST', '/courts', token, courtPayload);
  const court1 = court1Res.data;
  record('Add a new court', Boolean(court1?.id), `HTTP ${court1Res.status}`);

  const court1Again = await req('POST', '/courts', token, courtPayload);
  record('Re-adding the same court reuses the record (no duplicate)', court1Again.data?.id === court1.id, court1Again.data?.id);

  const court2 = (await req('POST', '/courts', token, {
    categoryId: category.id,
    name: `${RUN} Family Court`,
    location: 'Madurai',
  })).data;
  record('Second court created for change test', Boolean(court2?.id));

  // ── Cases ─────────────────────────────────────────────────
  const casePayload = {
    caseTitle: `${RUN} Rajan vs State`,
    caseNumber: `${RUN}/101`,
    caseType: 'Civil Suit',
    courtId: court1.id,
    filingDate: isoDate(-30),
    nextHearingDate: isoDate(3),
    respondentName: 'State of Tamil Nadu',
    clientIds: [client.id],
  };
  const case1Res = await req('POST', '/cases', token, casePayload);
  const case1 = case1Res.data;
  record('Create case for an existing client', case1Res.status === 201 && case1?.id, `HTTP ${case1Res.status}`);
  record('Case fee status defaults to PENDING', case1?.feeStatus === 'PENDING', case1?.feeStatus);
  record('Case links to the selected client', case1?.clientCases?.[0]?.clientId === client.id);

  const case2 = (await req('POST', '/cases', token, {
    ...casePayload,
    caseNumber: `${RUN}/102`,
    caseTitle: `${RUN} Rajan vs Bank`,
    caseType: 'Cheque Bounce Case',
    courtId: court1.id,
    clientIds: [client.id],
  })).data;
  record('Second case under the same client', Boolean(case2?.id));

  const clientWithCases = await req('GET', `/clients/${client.id}`, token);
  record('Client profile lists both linked cases', (clientWithCases.data?.clientCases || []).length >= 2);

  const caseSearch = await req('GET', `/cases?search=${encodeURIComponent('Rajan Kumar')}`, token);
  record('Search cases by client name', (caseSearch.data?.data || []).some((c) => c.id === case1.id));

  const moved = await req('PUT', `/cases/${case1.id}`, token, { courtId: court2.id });
  record('Change a case court', moved.status === 200 && moved.data.courtId === court2.id, `HTTP ${moved.status}`);
  record('Changing court does not change the client', moved.data?.clientCases?.[0]?.clientId === client.id);

  const renameCourt = await req('PUT', `/courts/${court2.id}`, token, { name: `${RUN} Family Court (Renamed)` });
  const caseAfterRename = await req('GET', `/cases/${case1.id}`, token);
  record(
    'Editing a court keeps linked cases correct',
    renameCourt.status === 200 && caseAfterRename.data?.court?.name?.includes('Renamed'),
    caseAfterRename.data?.court?.name,
  );

  const blockedCourtDelete = await req('DELETE', `/courts/${court2.id}`, token);
  record('Court linked to cases cannot be deleted', blockedCourtDelete.status === 409, `HTTP ${blockedCourtDelete.status}`);

  const foreignCase = await req('GET', `/cases/${case1.id}`, otherToken);
  record('Other advocate cannot read the case', foreignCase.status === 404, `HTTP ${foreignCase.status}`);

  const foreignUpdate = await req('PUT', `/cases/${case1.id}`, otherToken, { caseTitle: 'hijack' });
  record('Other advocate cannot edit the case', foreignUpdate.status === 404, `HTTP ${foreignUpdate.status}`);

  const badClientCase = await req('POST', '/cases', token, {
    ...casePayload,
    caseNumber: `${RUN}/bad`,
    clientIds: ['does-not-exist'],
  });
  record('Case creation rejects an unverified client id', [400, 403, 404].includes(badClientCase.status), `HTTP ${badClientCase.status}`);

  // ── Fee status ────────────────────────────────────────────
  const feeReceived = await req('PUT', `/cases/${case1.id}`, token, { feeStatus: 'RECEIVED' });
  record('Case fee RECEIVED via checkbox state', feeReceived.data?.feeStatus === 'RECEIVED', feeReceived.data?.feeStatus);
  const feePending = await req('PUT', `/cases/${case1.id}`, token, { feeStatus: 'PENDING' });
  record('Case fee back to PENDING', feePending.data?.feeStatus === 'PENDING', feePending.data?.feeStatus);

  const clientFee = await req('PUT', `/clients/${client.id}`, token, { feeStatus: 'RECEIVED' });
  record('Client fee RECEIVED', clientFee.data?.feeStatus === 'RECEIVED', clientFee.data?.feeStatus);
  const clientFeeBack = await req('PUT', `/clients/${client.id}`, token, { feeStatus: 'PENDING' });
  record('Client fee back to PENDING', clientFeeBack.data?.feeStatus === 'PENDING', clientFeeBack.data?.feeStatus);
  const badFee = await req('PUT', `/clients/${client.id}`, token, { feeStatus: 'PARTIAL' });
  record('No other fee states are accepted', badFee.status === 404 || badFee.status === 400, `HTTP ${badFee.status}`);

  // ── Tasks ─────────────────────────────────────────────────
  const generalTask = (await req('POST', '/tasks', token, {
    title: `${RUN} General task`,
    dueDate: isoDate(0),
    priority: 'LOW',
  })).data;
  record('Create a task without client or case', Boolean(generalTask?.id));
  record('Task client/case links are optional', generalTask?.clientId === null && generalTask?.caseId === null);

  const clientTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Client-only task`,
    clientId: client.id,
    dueDate: isoDate(1),
    priority: 'HIGH',
  })).data;
  record('Link a task to a client', clientTask?.clientId === client.id && clientTask?.caseId === null);

  const caseTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Case task`,
    caseId: case2.id,
    dueDate: isoDate(2),
    priority: 'URGENT',
  })).data;
  record('Link a task to a case and derive its client', caseTask?.caseId === case2.id && caseTask?.clientId === client.id,
    `client=${caseTask?.clientId}`);

  const unrelatedCase = (await req('POST', '/cases', token, {
    caseTitle: `${RUN} Other client case`,
    caseNumber: `${RUN}/103`,
    caseType: 'Other',
    courtId: court1.id,
    clientIds: [client.id],
  })).data;
  const otherClient = (await req('POST', '/clients', token, {
    name: `${RUN} Meena`,
    phone: '9876500002',
  })).data;
  const mismatch = await req('POST', '/tasks', token, {
    title: `${RUN} Mismatch`,
    caseId: unrelatedCase.id,
    clientId: otherClient.id,
  });
  record('Task rejects a client/case mismatch', mismatch.status === 400, `HTTP ${mismatch.status}`);

  const foreignLink = await req('POST', '/tasks', otherToken, {
    title: `${RUN} Foreign link`,
    caseId: case1.id,
  });
  record("Task rejects another advocate's case", foreignLink.status === 403, `HTTP ${foreignLink.status}`);

  const rescheduled = await req('PUT', `/tasks/${caseTask.id}`, token, {
    dueDate: isoDate(5), dueTime: '10:30', priority: 'MEDIUM', status: 'IN_PROGRESS',
  });
  record('Edit and reschedule a task', rescheduled.status === 200 && practiceKey(rescheduled.data.dueDate) === isoDate(5),
    rescheduled.data?.dueDate);

  const completed = await req('PATCH', `/tasks/${caseTask.id}/complete`, token);
  record('Complete a task', completed.data?.status === 'COMPLETED');
  record('Completing a task cancels its reminders', (await prisma.reminder.count({ where: { taskId: caseTask.id, isCancelled: false } })) === 0);
  const reopened = await req('PATCH', `/tasks/${caseTask.id}/reopen`, token);
  record('Reopen a completed task', reopened.data?.status === 'PENDING');

  const overdueTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Overdue task`,
    dueDate: isoDate(-2),
    priority: 'HIGH',
  })).data;
  const overdueList = await req('GET', '/tasks?filter=overdue&limit=100', token);
  record('Overdue tasks are returned', (overdueList.data?.data || []).some((t) => t.id === overdueTask.id));
  record('Overdue task carries a derived OVERDUE status',
    (overdueList.data?.data || []).find((t) => t.id === overdueTask.id)?.effectiveStatus === 'OVERDUE');

  const taskSearch = await req('GET', `/tasks?search=${encodeURIComponent('Overdue task')}`, token);
  record('Search tasks', (taskSearch.data?.data || []).some((t) => t.id === overdueTask.id));

  const foreignTaskGet = await req('GET', `/tasks/${generalTask.id}`, otherToken);
  record('Other advocate cannot read a task', foreignTaskGet.status === 404, `HTTP ${foreignTaskGet.status}`);
  const foreignTaskUpdate = await req('PUT', `/tasks/${generalTask.id}`, otherToken, { title: 'hijack' });
  record('Other advocate cannot modify a task', foreignTaskUpdate.status === 404, `HTTP ${foreignTaskUpdate.status}`);

  await req('DELETE', `/tasks/${generalTask.id}`, token);
  const deletedTask = await req('GET', `/tasks/${generalTask.id}`, token);
  record('Delete a task', deletedTask.status === 404, `HTTP ${deletedTask.status}`);

  // ── Calendar ──────────────────────────────────────────────
  const monthFrom = `${isoDate(-1)}T00:00:00+05:30`;
  const monthTo = `${isoDate(10)}T23:59:59+05:30`;
  const calendar = await req('GET', `/calendar?from=${encodeURIComponent(monthFrom)}&to=${encodeURIComponent(monthTo)}`, token);
  const events = Array.isArray(calendar.data) ? calendar.data : [];
  record('Calendar returns synthesized events', calendar.status === 200 && events.length > 0, `${events.length} events`);

  const dueTaskEvents = events.filter((e) => e.taskId === caseTask.id && e.eventType === 'TASK');
  record('Task due date appears on the calendar', dueTaskEvents.length === 1, `${dueTaskEvents.length} task event(s)`);
  record('Calendar marks the event as a task', dueTaskEvents[0]?.source === 'TASK');

  const hearingEvents = events.filter((e) => e.eventType === 'HEARING' && e.caseId === case1.id);
  record('Case hearing appears on the calendar', hearingEvents.length === 1, `${hearingEvents.length} hearing event(s)`);
  record('Hearing event is not a task', hearingEvents[0]?.source === 'CASE' && !hearingEvents[0]?.taskId);

  // Move the hearing and confirm the calendar does not add a second event.
  const newHearing = isoDate(7);
  await req('PUT', `/cases/${case1.id}`, token, { nextHearingDate: newHearing });
  const calendarAfterHearing = await req('GET', `/calendar?from=${encodeURIComponent(monthFrom)}&to=${encodeURIComponent(monthTo)}`, token);
  const hearingsAfter = (calendarAfterHearing.data || []).filter((e) => e.eventType === 'HEARING' && e.caseId === case1.id);
  record('Rescheduled hearing appears once, on the new date',
    hearingsAfter.length === 1 && practiceKey(hearingsAfter[0].startDate) === newHearing,
    hearingsAfter.map((e) => e.startDate).join(','));

  // Reschedule a task and confirm its calendar event moved.
  const movedTaskDate = isoDate(6);
  await req('PUT', `/tasks/${caseTask.id}`, token, { dueDate: movedTaskDate });
  const calendarAfterTask = await req('GET', `/calendar?from=${encodeURIComponent(monthFrom)}&to=${encodeURIComponent(monthTo)}`, token);
  const movedTaskEvents = (calendarAfterTask.data || []).filter((e) => e.eventType === 'TASK' && e.taskId === caseTask.id);
  record('Rescheduling a task moves its calendar event', movedTaskEvents.length === 1 && practiceKey(movedTaskEvents[0].startDate) === movedTaskDate,
    movedTaskEvents.map((e) => e.startDate).join(','));

  // ── Reminders / Notifications ─────────────────────────────
  const beforeNotifications = await req('GET', '/notifications?limit=100', token);
  const beforeTotal = beforeNotifications.data?.meta?.total ?? 0;

  // A reminder already in the past exercises the missed-reminder catch-up.
  const pastReminderAt = new Date(Date.now() - 60_000).toISOString();
  const reminderTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Reminder task`,
    dueDate: isoDate(0),
    reminderAt: pastReminderAt,
    priority: 'HIGH',
  })).data;
  record('Task with a reminder is created', Boolean(reminderTask?.id));

  const reminderRows = await prisma.reminder.findMany({ where: { taskId: reminderTask.id } });
  record('Reminder is stored durably in the database', reminderRows.length === 1 && !reminderRows[0].isCancelled,
    `${reminderRows.length} row(s)`);

  const fired = await waitFor(async () => {
    const row = await prisma.reminder.findFirst({ where: { taskId: reminderTask.id, firedAt: { not: null } } });
    return row || null;
  }, 90_000, 3_000);
  record('Backend worker processes the due reminder', Boolean(fired), fired ? `firedAt=${fired.firedAt.toISOString()}` : 'timed out');

  const reminderNotification = fired
    ? await prisma.notification.findUnique({ where: { dedupeKey: `reminder:${fired.id}` } })
    : null;
  record('In-app notification is generated for the reminder', Boolean(reminderNotification),
    reminderNotification ? reminderNotification.title : 'missing');

  const reminderLogs = fired
    ? await prisma.reminderLog.findMany({ where: { reminderId: fired.id } })
    : [];
  record('Reminder delivery is logged once', reminderLogs.length === 1 && reminderLogs[0].channel === 'IN_APP',
    `${reminderLogs.length} log(s)`);

  if (reminderNotification) {
    const afterList = await req('GET', '/notifications?limit=100', token);
    record('Notification list count increased by exactly one', afterList.data?.meta?.total === beforeTotal + 1,
      `${beforeTotal} -> ${afterList.data?.meta?.total}`);

    const unreadBefore = (await req('GET', '/notifications/unread-count', token)).data?.count ?? 0;
    const markRead = await req('PATCH', `/notifications/${reminderNotification.id}/read`, token);
    const unreadAfter = (await req('GET', '/notifications/unread-count', token)).data?.count ?? 0;
    record('Mark a notification as read', markRead.status === 200 && unreadAfter === Math.max(0, unreadBefore - 1),
      `${unreadBefore} -> ${unreadAfter}`);

    const otherNotifications = await req('GET', '/notifications?limit=100', otherToken);
    const leaked = (otherNotifications.data?.data || []).some((n) => n.id === reminderNotification.id);
    record('Notifications are private to the owning advocate', !leaked);

    const allRead = await req('PATCH', '/notifications/read-all', token);
    const unreadFinal = (await req('GET', '/notifications/unread-count', token)).data?.count ?? -1;
    record('Mark all notifications as read', allRead.status === 200 && unreadFinal === 0, `unread=${unreadFinal}`);
  }

  // Rescheduling a reminder cancels the old row and queues the new time.
  const futureReminder = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const futureTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Future reminder`,
    dueDate: isoDate(1),
    reminderAt: futureReminder,
  })).data;
  const laterReminder = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  await req('PUT', `/tasks/${futureTask.id}`, token, { reminderAt: laterReminder });
  const futureRows = await prisma.reminder.findMany({ where: { taskId: futureTask.id }, orderBy: { createdAt: 'asc' } });
  const activeFuture = futureRows.filter((r) => !r.isCancelled);
  record('Rescheduling replaces the pending reminder', futureRows.length >= 2 && activeFuture.length === 1,
    `rows=${futureRows.length} active=${activeFuture.length}`);
  record('New reminder keeps the rescheduled time', activeFuture[0]?.scheduledAt.toISOString().slice(0, 16) === laterReminder.slice(0, 16),
    activeFuture[0]?.scheduledAt.toISOString());

  await req('PATCH', `/tasks/${futureTask.id}/complete`, token);
  const cancelledAfterComplete = await prisma.reminder.count({ where: { taskId: futureTask.id, isCancelled: false } });
  record('Completing a task cancels pending reminders', cancelledAfterComplete === 0);

  // Deleting a task cancels its reminders and prevents future notifications.
  const deleteTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Delete reminder`,
    dueDate: isoDate(1),
    reminderAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
  })).data;
  await req('DELETE', `/tasks/${deleteTask.id}`, token);
  const cancelledAfterDelete = await prisma.reminder.count({ where: { taskId: deleteTask.id, isCancelled: false } });
  record('Deleting a task cancels pending reminders', cancelledAfterDelete === 0);

  // ── Timezone ──────────────────────────────────────────────
  const tzTask = (await req('POST', '/tasks', token, {
    title: `${RUN} Timezone task`,
    dueDate: '2026-11-16',
    reminderAt: '2026-11-17T00:00',
  })).data;
  const tzRow = await prisma.task.findUnique({ where: { id: tzTask.id } });
  record('Bare date is stored as Asia/Kolkata midnight',
    tzRow?.dueDate?.toISOString() === '2026-11-15T18:30:00.000Z', tzRow?.dueDate?.toISOString());
  record('Wall-clock reminder is stored as Asia/Kolkata time',
    tzRow?.reminderAt?.toISOString() === '2026-11-16T18:30:00.000Z', tzRow?.reminderAt?.toISOString());
  record('Midnight reminder stays on the intended IST date',
    tzRow?.reminderAt && new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(tzRow.reminderAt) === '2026-11-17');

  const tzCalendar = await req('GET', '/calendar?from=2026-11-15&to=2026-11-18', token);
  const tzEvents = (tzCalendar.data || []).filter((e) => e.taskId === tzTask.id);
  record('Calendar keeps the IST date without shifting',
    tzEvents.some((e) => e.eventType === 'TASK' && practiceKey(e.startDate) === '2026-11-16'),
    tzEvents.map((e) => `${e.eventType}:${e.startDate}`).join(', '));

  await req('PUT', `/tasks/${tzTask.id}`, token, { reminderAt: null });
  await req('DELETE', `/tasks/${tzTask.id}`, token);

  // ── Cleanup ───────────────────────────────────────────────
  await req('PUT', `/clients/${client.id}`, token, {}).catch(() => null);
  record('Phase 5 test suite completed', true, `${passed} passed, ${failed} failed`);
}

main()
  .catch((err) => {
    failed += 1;
    console.error('FATAL', err);
  })
  .finally(async () => {
    await prisma.$disconnect();
    console.log(`\nRESULT ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
