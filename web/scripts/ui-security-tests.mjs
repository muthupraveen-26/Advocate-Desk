/**
 * Phase 3 UI security tests (Playwright).
 *
 * Runs against the local web app + API with the disposable @example.test
 * fixtures created by api/scripts/tests/admin-rbac-test-fixtures.cjs.
 *
 * Usage:
 *   PHASE3_TEST_PASSWORD='...' node web/scripts/ui-security-tests.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.PHASE3_WEB_URL || 'http://localhost:3000';
const PASSWORD = String(process.env.PHASE3_TEST_PASSWORD || '');
if (!PASSWORD) {
  console.error('[phase3-ui] Set PHASE3_TEST_PASSWORD.');
  process.exit(1);
}
if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('[phase3-ui] Refusing to run with NODE_ENV=production.');
  process.exit(1);
}

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function newPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  return { context, page: await context.newPage() };
}

async function advocateLogin(page) {
  await page.goto(`${BASE}/auth/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', 'phase3-advocate@example.test');
  await page.fill('#login-password', PASSWORD);
  await page.locator('form.auth-form button[type="submit"], form.auth-form button.btn-primary').first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function adminLogin(page, email, expectSuccess = true) {
  await page.goto(`${BASE}/admin/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await page.locator('button[type="submit"], button.btn-primary').first().click();
  if (expectSuccess) {
    await page.waitForURL(/\/admin$/, { timeout: 20000 });
    await page.waitForSelector('.app-sidebar', { timeout: 20000 });
  }
}

async function sidebarText(page) {
  return (await page.locator('.app-sidebar').innerText()).toLowerCase();
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // ── Advocate desktop / mobile navigation ────────────────────────────────
    {
      const { context, page } = await newPage(browser);
      await advocateLogin(page);
      const adminLinks = await page.locator('.app-sidebar a[href^="/admin"]').count();
      const nav = await sidebarText(page);
      check('Advocate desktop sidebar has no /admin link', adminLinks === 0, `${adminLinks} found`);
      check('Advocate desktop sidebar does not advertise Admin Portal', !nav.includes('admin portal'));

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#mobile-menu-btn').click({ force: true });
      await page.waitForSelector('.app-sidebar.open', { timeout: 10000 });
      const mobileAdminLinks = await page.locator('.app-sidebar a[href^="/admin"]').count();
      const mobileNav = await sidebarText(page);
      check('Advocate mobile sidebar has no /admin link', mobileAdminLinks === 0, `${mobileAdminLinks} found`);
      check('Advocate mobile sidebar does not advertise Admin Portal', !mobileNav.includes('admin portal'));

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      const body = (await page.locator('body').innerText()).toLowerCase();
      check(
        'Advocate opening /admin sees a clean access-denied page',
        body.includes('access denied') && !body.includes('secure admin session'),
        page.url(),
      );
      await context.close();
    }

    // ── Unauthenticated admin URL ───────────────────────────────────────────
    {
      const { context, page } = await newPage(browser);
      await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL(/\/admin\/login/, { timeout: 15000 });
      check('Unauthenticated /admin redirects to admin sign-in', /\/admin\/login/.test(page.url()), page.url());
      await context.close();
    }

    // ── Advocate credentials at the admin login ─────────────────────────────
    {
      const { context, page } = await newPage(browser);
      await adminLogin(page, 'phase3-advocate@example.test', false);
      await page.waitForSelector('.form-error', { timeout: 15000 });
      const error = await page.locator('.form-error').innerText();
      check('Advocate credentials rejected at admin sign-in', /administrator|invalid/i.test(error), error.trim());
      check('Advocate stays on admin login page', /\/admin\/login/.test(page.url()), page.url());
      await context.close();
    }

    // ── Suspended administrator ─────────────────────────────────────────────
    {
      const { context, page } = await newPage(browser);
      await adminLogin(page, 'phase3-suspended@example.test', false);
      await page.waitForSelector('.form-error', { timeout: 15000 });
      const error = await page.locator('.form-error').innerText();
      check('Suspended administrator cannot sign in', /invalid|suspend|credential/i.test(error), error.trim());
      await context.close();
    }

    // ── Limited ADMIN navigation and direct routes ──────────────────────────
    {
      const { context, page } = await newPage(browser);
      await adminLogin(page, 'phase3-admin@example.test');
      const nav = await sidebarText(page);
      check('Limited ADMIN sees Template Management', nav.includes('template management'));
      check('Limited ADMIN sees Payment Management', nav.includes('payment management'));
      check('Limited ADMIN does not see Revenue & Reports', !nav.includes('revenue'));
      check('Limited ADMIN does not see Administrator Accounts', !nav.includes('administrator accounts'));
      check('Limited ADMIN does not see Security & Audit Logs', !nav.includes('security & audit'));

      await page.goto(`${BASE}/admin/revenue`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      let body = (await page.locator('body').innerText()).toLowerCase();
      check('Limited ADMIN direct URL /admin/revenue is denied', body.includes('access denied'), page.url());

      await page.goto(`${BASE}/admin/admins`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      body = (await page.locator('body').innerText()).toLowerCase();
      check('Limited ADMIN direct URL /admin/admins is denied', body.includes('access denied'), page.url());
      await context.close();
    }

    // ── SUPER_ADMIN navigation ──────────────────────────────────────────────
    {
      const { context, page } = await newPage(browser);
      await adminLogin(page, 'phase3-super@example.test');
      const nav = await sidebarText(page);
      for (const label of [
        'dashboard',
        'template management',
        'payment management',
        'refund management',
        'revenue & reports',
        'administrator accounts',
        'admin settings',
        'security & audit logs',
      ]) {
        check(`SUPER_ADMIN sidebar shows ${label}`, nav.includes(label));
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#admin-mobile-menu-btn').click({ force: true });
      await page.waitForSelector('.app-sidebar.open', { timeout: 10000 });
      check('Admin mobile menu button works', await page.locator('.app-sidebar.open').isVisible());
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((row) => !row.pass);
  console.log(`\n${results.length - failed.length}/${results.length} UI security tests passed.`);
  if (failed.length) {
    console.log('FAILED:', JSON.stringify(failed, null, 2));
    process.exitCode = 1;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
