/**
 * Browser smoke test for the template marketplace UI (Playwright).
 *
 * Requires web dev server (:3000) and API (:3001). Verifies the marketplace,
 * My Templates, template details and the admin console render with real data,
 * including the exact-name search and the admin-only guard.
 *
 * Usage: node scripts/marketplace-ui-smoke.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const apiDir = path.join(repoRoot, 'api');
const requireWeb = createRequire(path.join(repoRoot, 'web', 'package.json'));
const { chromium } = requireWeb('playwright');
const requireApi = createRequire(path.join(apiDir, 'package.json'));
const { PrismaClient } = requireApi('@prisma/client');

const WEB = process.env.WEB_BASE_URL || 'http://localhost:3000';
const API = process.env.API_BASE || 'http://localhost:3001/api/v1';
const prisma = new PrismaClient();
const stamp = Date.now();
let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (ok) pass++;
  else fail++;
};

async function api(endpoint, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload = form;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}${endpoint}`, { method, headers, body: payload });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  return { status: res.status, data };
}

function fixture() {
  const uploads = path.join(apiDir, 'uploads');
  const stack = [uploads];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.toLowerCase().endsWith('.docx')) return full;
    }
  }
  throw new Error('No DOCX fixture found');
}

async function main() {
  console.log('\n=== Template Marketplace UI Smoke Test ===\n');

  const email = `ui-${stamp}@example.test`;
  const password = 'Marketplace#Test123';
  const reg = await api('/auth/register', {
    method: 'POST',
    body: { name: 'UI Smoke Advocate', email, phone: '9876543210', password },
  });
  if (!reg.data?.accessToken) throw new Error('Registration failed');
  let { accessToken: token, user } = reg.data;

  const categories = await api('/document-templates/categories', { token });
  const category = categories.data?.[0];
  const name = `UI Smoke Template ${stamp}`;
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(fixture())], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), 'ui-smoke.docx');
  form.append('name', name);
  form.append('description', 'UI smoke marketplace template');
  form.append('categoryId', category.id);
  form.append('category', category.name);
  form.append('price', '2500');
  form.append('listed', 'true');
  const uploaded = await api('/document-templates/private', { method: 'POST', token, form });
  if (!uploaded.data?.id) throw new Error('Template upload failed');
  const templateId = uploaded.data.id;

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  const seed = async (authToken, authUser) => {
    await page.addInitScript((auth) => {
      localStorage.setItem('ad_access_token', auth.token);
      localStorage.setItem('ad_refresh_token', auth.token);
      localStorage.setItem('ad_user', JSON.stringify(auth.user));
      localStorage.setItem('ad-auth', JSON.stringify({ state: { user: auth.user, isAuthenticated: true }, version: 0 }));
    }, { token: authToken, user: authUser });
  };

  try {
    await seed(token, user);

    // Marketplace
    await page.goto(`${WEB}/dashboard/templates`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('input[placeholder*="template name"]', { timeout: 60000 });
    await page.fill('input[placeholder*="template name"]', name);
    await page.waitForTimeout(1400);
    const cardText = await page.textContent('body');
    check('Marketplace renders the exact uploaded template', cardText.includes(name), name);
    check('Marketplace shows the uploader', cardText.includes('UI Smoke Advocate'));

    // Opening the card detail page
    await page.click(`text=${name}`);
    await page.waitForURL(`**/dashboard/templates/${templateId}`, { timeout: 60000 });
    await page.waitForTimeout(1200);
    const detailText = await page.textContent('body');
    check('Template details page shows the original preview', detailText.includes('Original Document Preview'));
    check('Template details page shows the price', detailText.includes('₹25.00'));
    check('Template details page shows the owner', detailText.includes('UI Smoke Advocate'));

    // My Templates
    await page.goto(`${WEB}/dashboard/templates/mine`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(1500);
    const mineText = await page.textContent('body');
    check('My Templates lists the uploaded template', mineText.includes(name));
    check('My Templates shows listing state', mineText.includes('LISTED'));
    check('My Templates shows earnings cards', mineText.includes('Lifetime earnings'));

    // Non-admin guard
    await page.goto(`${WEB}/dashboard/admin/templates`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(1200);
    const deniedText = await page.textContent('body');
    check('Non-admin sees the access guard', deniedText.includes('Administrator access required'));

    // Promote and verify admin console
    await prisma.user.update({ where: { email }, data: { role: 'SUPER_ADMIN' } });
    const relogin = await api('/auth/login', { method: 'POST', body: { email, password } });
    token = relogin.data.accessToken;
    user = relogin.data.user;

    // A fresh context is required: addInitScript re-applies the old
    // non-admin session on every navigation of the first context.
    const adminCtx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
    const adminPage = await adminCtx.newPage();
    adminPage.on('pageerror', (error) => pageErrors.push(String(error)));
    await adminPage.addInitScript((auth) => {
      localStorage.setItem('ad_access_token', auth.token);
      localStorage.setItem('ad_refresh_token', auth.token);
      localStorage.setItem('ad_user', JSON.stringify(auth.user));
      localStorage.setItem('ad-auth', JSON.stringify({ state: { user: auth.user, isAuthenticated: true }, version: 0 }));
    }, { token, user });

    await adminPage.goto(`${WEB}/dashboard/admin/templates`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await adminPage.waitForSelector('text=Template Management Console', { timeout: 60000 });
    const adminText = await adminPage.textContent('body');
    check('Admin console renders for an administrator', adminText.includes('Template Management Console'));
    check('Admin console exposes marketplace tabs',
      ['All Templates', 'Moderation', 'Categories', 'Transactions', 'Earnings & Payouts', 'Downloads', 'Reports', 'Settings']
        .every((label) => adminText.includes(label)));

    await adminPage.click('button.tab:has-text("Settings")');
    await adminPage.waitForTimeout(600);
    const settingsText = await adminPage.textContent('body');
    check('Admin settings include commission configuration', settingsText.includes('Advocate revenue share'));
    check('Admin settings include purchase policy', settingsText.includes('Purchase access window'));

    await adminPage.click('button.tab:has-text("All Templates")');
    await adminPage.waitForTimeout(1200);
    const templatesText = await adminPage.textContent('body');
    check('Admin template table lists the uploaded template', templatesText.includes(name));

    check('No uncaught browser page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    await adminCtx.close();
  } finally {
    await browser.close();
    await prisma.user.delete({ where: { email } }).catch(() => null);
    console.log('\n(Test account and template cleaned up.)');
  }

  console.log(`\n=== ${pass}/${pass + fail} UI checks passed ===\n`);
  if (fail) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('\nUI smoke test aborted:', error?.message || error);
    if (error?.stack) console.error(error.stack.split('\n').slice(0, 8).join('\n'));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
