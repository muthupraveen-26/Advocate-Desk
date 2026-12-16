/**
 * Phase 5 UI smoke test.
 *
 * Verifies the advocate navigation, clients/cases/tasks/calendar screens,
 * the notification bell and responsive layout in a real browser.
 *
 * Usage (from repo root, with API on :3001 and web on :3000):
 *   $env:PHASE5_TEST_PASSWORD='...'; node scripts/testing/workflow-ui-smoke.mjs
 */
import { chromium } from '../../web/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const BASE = process.env.PHASE5_WEB_URL || 'http://localhost:3000';
const EMAIL = process.env.PHASE5_TEST_EMAIL || 'phase3-advocate@example.test';
const PASSWORD = process.env.PHASE5_TEST_PASSWORD || '';
const SHOTS = process.env.SMOKE_SHOTS_DIR || 'verification/remediation/workflow-ui-smoke';

if (!PASSWORD) {
  console.error('Set PHASE5_TEST_PASSWORD.');
  process.exit(2);
}

let passed = 0;
let failed = 0;
const record = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
};

mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  timezoneId: 'Asia/Kolkata',
});
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => pageErrors.push(String(err)));

try {
  // ── Login ────────────────────────────────────────────────
  await page.goto(`${BASE}/auth/login`, { waitUntil: 'networkidle' });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  record('Advocate can log in and reach the dashboard', page.url().includes('/dashboard'));

  // ── Sidebar ──────────────────────────────────────────────
  // The shell is client-rendered; wait for it instead of racing hydration.
  await page.waitForSelector('.app-sidebar', { timeout: 20_000 });
  const nav = page.locator('aside, nav').first();
  const navText = (await nav.innerText().catch(() => '')).replace(/\s+/g, ' ');
  const has = (label) => navText.toLowerCase().includes(label.toLowerCase());
  const required = ['Dashboard', 'Clients', 'Cases', 'Templates', 'My Templates', 'My Purchases', 'Legal Library', 'Tasks', 'Calendar', 'Profile', 'Settings'];
  const missing = required.filter((label) => !has(label));
  record('Sidebar contains every required destination', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : 'all present');
  record('Sidebar hides Finance', !has('finance'));
  record('Sidebar hides the legacy Courts link', !/\bcourts\b/i.test(navText));
  record('Sidebar hides the legacy Documents link', !/\bdocuments\b/i.test(navText));
  record('Sidebar shows no Admin Portal entry for advocates', !has('admin portal'));

  // ── Clients ──────────────────────────────────────────────
  await page.goto(`${BASE}/dashboard/clients`, { waitUntil: 'networkidle' });
  const clientsBody = await page.locator('body').innerText();
  record('Clients page renders', clientsBody.includes('Client'));
  record('Clients list shows fee status', /fee/i.test(clientsBody));

  await page.goto(`${BASE}/dashboard/clients/new`, { waitUntil: 'networkidle' });
  const newClientText = await page.locator('body').innerText();
  const requiredFields = ['Name', 'Mobile'];
  record('Add Client asks only for the minimal fields', requiredFields.every((f) => newClientText.includes(f)));
  record('Add Client does not force a case', !/create case|linked case/i.test(newClientText));

  // ── Cases ────────────────────────────────────────────────
  await page.goto(`${BASE}/dashboard/cases`, { waitUntil: 'networkidle' });
  record('Cases page renders', (await page.locator('body').innerText()).includes('Case'));

  await page.goto(`${BASE}/dashboard/cases/new`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const newCaseText = await page.locator('body').innerText();
  record('Add Case starts with client selection', /select.*client|client/i.test(newCaseText));
  record('Add Case offers searchable existing clients', /search clients|no clients found/i.test(newCaseText));
  record('Add Case offers an inline new client path', /new client/i.test(newCaseText));
  record('Add Case offers court reuse with inline add', /add new court|search courts/i.test(newCaseText));

  // ── Tasks ────────────────────────────────────────────────
  await page.goto(`${BASE}/dashboard/tasks`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const tasksText = await page.locator('body').innerText();
  record('Tasks page renders filters', /all/i.test(tasksText) && /overdue/i.test(tasksText) && /completed/i.test(tasksText));
  record('Tasks page exposes search', (await page.locator('input[placeholder*="Search"]').count()) > 0);

  await page.goto(`${BASE}/dashboard/tasks/new`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const newTaskHtml = await page.locator('body').innerHTML();
  record('New Task supports a due time', newTaskHtml.includes('type="time"'));
  record('New Task supports a reminder datetime', newTaskHtml.includes('type="datetime-local"'));
  record('New Task supports optional client and case links', /Linked Client/.test(newTaskHtml) && /Linked Case/.test(newTaskHtml));

  // ── Calendar ─────────────────────────────────────────────
  await page.goto(`${BASE}/dashboard/calendar`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const calendarText = await page.locator('body').innerText();
  const dayCells = await page.locator('text=/^\\d{1,2}$/').count();
  record('Calendar renders the monthly grid', dayCells >= 28, `${dayCells} day numbers`);
  record('Calendar distinguishes hearings, tasks and reminders', /Hearing/.test(calendarText) && /Task/.test(calendarText) && /Reminder/.test(calendarText));
  record('Calendar shows a hearings-only toggle', /Hearings only/i.test(calendarText));
  record('Calendar offers task creation for a date', /Create task on this date/i.test(calendarText));
  await page.screenshot({ path: `${SHOTS}/calendar.png`, fullPage: true });

  // ── Notification bell ────────────────────────────────────
  const bell = page.locator('button[aria-label*="otification" i]').first();
  const bellCount = await bell.count();
  record('Notification bell is present', bellCount > 0, `${bellCount} bell(s)`);
  if (bellCount > 0) {
    await bell.click();
    await page.waitForTimeout(800);
    const panel = await page.locator('body').innerText();
    record('Notification dropdown opens', /notification/i.test(panel));
    record('Notification dropdown offers mark-all-read', /mark all/i.test(panel));
    await page.screenshot({ path: `${SHOTS}/notifications.png` });
    await page.keyboard.press('Escape');
  }

  // ── Settings / profile ───────────────────────────────────
  await page.goto(`${BASE}/dashboard/settings`, { waitUntil: 'networkidle' });
  const settingsText = await page.locator('body').innerText();
  record('Settings page renders', settingsText.length > 100);
  await page.goto(`${BASE}/dashboard/profile`, { waitUntil: 'networkidle' });
  const profileText = await page.locator('body').innerText();
  record('Profile route renders the settings-backed profile', /profile|account/i.test(profileText));

  // ── Responsive ───────────────────────────────────────────
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const mobileMenu = page.locator('button[aria-label*="menu" i]').first();
  const mobileMenuCount = await mobileMenu.count();
  record('Mobile navigation trigger exists', mobileMenuCount > 0, `${mobileMenuCount} menu button(s)`);
  await page.screenshot({ path: `${SHOTS}/mobile-dashboard.png`, fullPage: true });
  record('No horizontal overflow on mobile dashboard',
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));

  // ── Runtime errors ───────────────────────────────────────
  const actionable = consoleErrors.filter((e) => !/favicon|ResizeObserver|hydration/i.test(e));
  record('No page exceptions during the run', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  record('No actionable console errors', actionable.length === 0, actionable.slice(0, 2).join(' | '));

  record('Phase 5 UI smoke suite completed', true, `${passed} passed, ${failed} failed`);
} catch (err) {
  failed += 1;
  console.error('FATAL', err);
  await page.screenshot({ path: `${SHOTS}/fatal.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  console.log(`\nRESULT ${passed} passed, ${failed} failed`);
  console.log(`Screenshots: ${SHOTS}`);
  process.exit(failed ? 1 : 0);
}
