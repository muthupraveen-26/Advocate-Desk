/**
 * End-to-end acceptance test for the Legal Document Template Marketplace.
 *
 * Verifies, against a running API (default http://localhost:3001):
 *   1. advocate uploads a DOCX template with a custom name + price
 *   2. another user finds it by exact name in marketplace search
 *   3. opening it creates an independent working copy (original untouched)
 *   4. download is blocked before payment and allowed after server verification
 *   5. the original template file is never directly downloadable by buyers
 *   6. advocates cannot edit/delete another advocate's template
 *   7. revenue split is recorded; admin analytics/transactions/reports work
 *
 * The API must run with RAZORPAY_MODE=demo (non-production) so the payment
 * can be simulated locally without contacting Razorpay.
 *
 * Usage: node scripts/marketplace-acceptance.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const apiDir = path.join(repoRoot, 'api');
const require = createRequire(path.join(apiDir, 'package.json'));
const { PrismaClient } = require('@prisma/client');

const BASE = process.env.API_BASE || 'http://localhost:3001/api/v1';
const stamp = Date.now();
const prisma = new PrismaClient();

const results = [];
let adminId = null;
let buyerId = null;
let sellerId = null;

function ok(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail = '') {
  results.push({ name, ok: false, detail });
  console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
}
function check(condition, name, detail = '') {
  if (condition) ok(name, detail);
  else fail(name, detail);
}

async function request(method, endpoint, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${endpoint}`, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function register(label) {
  const email = `mkt-${label}-${stamp}@example.test`;
  const password = 'Marketplace#Test123';
  const res = await request('POST', '/auth/register', {
    body: { name: `Mkt ${label}`, email, phone: '9876543210', password },
  });
  if (res.status >= 300) throw new Error(`register ${label}: ${res.status} ${JSON.stringify(res.data)}`);
  return { email, password, token: res.data.accessToken, user: res.data.user };
}

async function login(email, password) {
  const res = await request('POST', '/auth/login', { body: { email, password } });
  if (res.status >= 300) throw new Error(`login ${email}: ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}

function findFixture() {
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
  throw new Error('No .docx fixture found under api/uploads');
}

async function main() {
  console.log('\n=== Advocate Desk — Template Marketplace Acceptance Test ===\n');

  const settingsBefore = await prisma.platformSettings.findUnique({ where: { id: 'default' } });

  // ── Accounts ────────────────────────────────────────────────────────────
  const seller = await register('seller');
  const buyer = await register('buyer');
  const admin = await register('admin');
  sellerId = seller.user.id;
  buyerId = buyer.user.id;
  adminId = admin.user.id;

  await prisma.user.update({ where: { email: admin.email }, data: { role: 'SUPER_ADMIN' } });
  const adminLogin = await login(admin.email, admin.password);
  const adminToken = adminLogin.accessToken;
  check(Boolean(adminToken), 'Admin account promoted and can log in');

  // Configure a 70% advocate revenue share for this test.
  const cfg = await request('PUT', '/admin/document-payments/settings', {
    token: adminToken,
    body: { advocateRevenuePercent: 70, moderationEnabled: false, purchaseAccessDays: 0 },
  });
  check(cfg.status === 200 && cfg.data.advocateRevenuePercent === 70, 'Admin can configure commission & policy');

  // ── Upload ──────────────────────────────────────────────────────────────
  const categories = await request('GET', '/document-templates/categories', { token: seller.token });
  const category = (categories.data || [])[0];
  check(Boolean(category?.id), 'Template categories available', category?.name);

  const fixture = findFixture();
  const templateName = `Acceptance Vakalatnama ${stamp}`;
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(fixture)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), 'acceptance.docx');
  form.append('name', templateName);
  form.append('description', 'Acceptance-test template, original formatting preserved.');
  form.append('categoryId', category.id);
  form.append('category', category.name);
  form.append('price', '5000'); // ₹50 in paise
  form.append('listed', 'true');

  const uploaded = await request('POST', '/document-templates/private', { token: seller.token, form });
  const templateId = uploaded.data?.id;
  check(uploaded.status < 300 && Boolean(templateId), 'Advocate uploads a DOCX template', uploaded.data?.name);
  check(uploaded.data?.pricingType === 'PAID' && uploaded.data?.effectivePrice === 5000, 'Per-template price stored', uploaded.data?.priceLabel);
  check(uploaded.data?.listingStatus === 'LISTED', 'Owner can list on marketplace');

  const storedOriginal = await prisma.documentTemplate.findUnique({ where: { id: templateId } });

  // ── Discovery ───────────────────────────────────────────────────────────
  const exact = await request('GET', `/document-templates?view=marketplace&exact=true&search=${encodeURIComponent(templateName)}`, { token: buyer.token });
  const rows = Array.isArray(exact.data) ? exact.data : [];
  check(rows.length === 1 && rows[0].id === templateId, 'Exact-name search returns the original upload');
  check(rows[0]?.uploader?.name === 'Mkt seller', 'Search result shows the uploader', rows[0]?.uploader?.name);

  const partial = await request('GET', `/document-templates?view=marketplace&search=${encodeURIComponent(`Vakalatnama ${stamp}`)}`, { token: buyer.token });
  check(Array.isArray(partial.data) && partial.data.some((row) => row.id === templateId), 'Partial-name search finds it');

  const adminOnly = await request('GET', '/document-templates?view=marketplace&authorType=admin', { token: buyer.token });
  check(Array.isArray(adminOnly.data) && !adminOnly.data.some((row) => row.id === templateId), 'Contributor filter excludes advocate templates');

  // ── Original protection ─────────────────────────────────────────────────
  const rawDownload = await request('GET', `/document-templates/${templateId}/download`, { token: buyer.token });
  check(rawDownload.status === 403, 'Buyer cannot download the protected original file', `HTTP ${rawDownload.status}`);

  const crossEdit = await request('PUT', `/document-templates/${templateId}`, { token: buyer.token, body: { name: 'hijacked' } });
  check(crossEdit.status === 404 || crossEdit.status === 403, "Advocate cannot edit another advocate's template", `HTTP ${crossEdit.status}`);

  const crossDelete = await request('DELETE', `/document-templates/${templateId}`, { token: buyer.token });
  check(crossDelete.status === 404 || crossDelete.status === 403, "Advocate cannot delete another advocate's template", `HTTP ${crossDelete.status}`);

  // ── Working copy ────────────────────────────────────────────────────────
  const generated = await request('POST', '/documents/generate', {
    token: buyer.token,
    body: { templateId, name: `${templateName} — working copy` },
  });
  const docId = generated.data?.id;
  check(generated.status < 300 && Boolean(docId), 'Opening a template creates an independent working copy');
  check(generated.data?.originalTemplateId === templateId, 'Working copy keeps the source template reference');

  const storedOriginalAfter = await prisma.documentTemplate.findUnique({ where: { id: templateId } });
  check(storedOriginalAfter.storageKey === storedOriginal.storageKey, 'Original template file was not overwritten');

  const locked = await request('GET', `/documents/${docId}/download?format=docx`, { token: buyer.token });
  check(locked.status === 402 && locked.data?.paymentRequired === true, 'Download is locked before verified payment', `HTTP ${locked.status}`);
  check(locked.data?.amountLabel === '₹50.00', 'Server quotes the per-template price', locked.data?.amountLabel);

  // ── Payment (demo gateway) ──────────────────────────────────────────────
  const order = await request('POST', '/document-payments/order', { token: buyer.token, body: { documentId: docId } });
  check(order.status < 300 && Boolean(order.data?.orderId), 'Payment order created');
  check(Boolean(order.data?.demo), 'Demo checkout active (run API with RAZORPAY_MODE=demo)');

  if (order.data?.demoCheckout) {
    const badSignature = await request('POST', '/document-payments/verify', {
      token: buyer.token,
      body: { ...order.data.demoCheckout, razorpay_signature: 'forged' },
    });
    check(badSignature.status >= 400, 'Forged payment signature is rejected', `HTTP ${badSignature.status}`);

    const verify = await request('POST', '/document-payments/verify', {
      token: buyer.token,
      body: order.data.demoCheckout,
    });
    check(verify.status < 300 && verify.data?.verified === true, 'Server verifies the payment signature');

    const downloaded = await request('GET', `/documents/${docId}/download?format=docx`, { token: buyer.token });
    check(downloaded.status === 200, 'DOCX download unlocks after verification');
  } else {
    fail('Payment verification (demo mode required)', 'Start API with RAZORPAY_MODE=demo');
  }

  // ── Earnings & records ──────────────────────────────────────────────────
  const earnings = await request('GET', '/document-payments/earnings', { token: seller.token });
  check(earnings.status === 200 && Number(earnings.data?.summary?.lifetimeAmount) >= 3500,
    'Advocate earnings split recorded (70%)', earnings.data?.summary?.lifetimeLabel);

  const history = await request('GET', '/document-payments/history', { token: buyer.token });
  check(Array.isArray(history.data) && history.data.some((p) => p.documentId === docId && p.status === 'PAID'),
    'Buyer purchase history records the transaction');

  // ── Report + admin console ──────────────────────────────────────────────
  const report = await request('POST', `/document-templates/${templateId}/report`, {
    token: buyer.token,
    body: { reason: 'Incorrect legal content', details: 'Automated acceptance report' },
  });
  check(report.status < 300, 'Buyer can report a marketplace template');

  const reportList = await request('GET', '/admin/document-templates/reports?status=OPEN', { token: adminToken });
  const reportRow = (reportList.data || []).find((r) => r.template?.id === templateId);
  check(Boolean(reportRow), 'Admin sees the open report');
  if (reportRow) {
    const resolved = await request('PATCH', `/admin/document-templates/reports/${reportRow.id}`, {
      token: adminToken,
      body: { action: 'dismiss', note: 'Acceptance test cleanup' },
    });
    check(resolved.status < 300 && resolved.data?.status === 'DISMISSED', 'Admin can resolve reports');
  }

  const stats = await request('GET', '/admin/document-templates/stats', { token: adminToken });
  check(stats.status === 200 && Number(stats.data?.summary?.totalRevenue) >= 5000, 'Admin analytics aggregate revenue', stats.data?.summary?.totalRevenueLabel);

  const transactions = await request('GET', '/admin/document-payments', { token: adminToken });
  check(Array.isArray(transactions.data) && transactions.data.some((t) => t.documentId === docId), 'Admin transaction ledger shows the sale');

  const downloads = await request('GET', '/admin/document-templates/downloads', { token: adminToken });
  check(Array.isArray(downloads.data) && downloads.data.some((d) => d.documentId === docId), 'Admin download log records the download');

  const forbidden = await request('GET', '/admin/document-templates', { token: buyer.token });
  check(forbidden.status === 403, 'Non-admin cannot access the admin console API', `HTTP ${forbidden.status}`);

  // ── Cleanup ─────────────────────────────────────────────────────────────
  if (settingsBefore) {
    await prisma.platformSettings.update({ where: { id: 'default' }, data: {
      advocateRevenuePercent: settingsBefore.advocateRevenuePercent,
      defaultTemplatePrice: settingsBefore.defaultTemplatePrice,
      moderationEnabled: settingsBefore.moderationEnabled,
      purchaseAccessDays: settingsBefore.purchaseAccessDays,
      payoutPolicy: settingsBefore.payoutPolicy,
    } });
  }
  for (const userId of [adminId, buyerId, sellerId].filter(Boolean)) {
    await prisma.user.delete({ where: { id: userId } }).catch(() => null);
  }
  console.log('\n(Test accounts and their data cleaned up.)');

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== ${results.length - failed.length}/${results.length} checks passed ===\n`);
  if (failed.length) {
    for (const row of failed) console.log(`FAILED: ${row.name}${row.detail ? ` — ${row.detail}` : ''}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error('\nAcceptance test aborted:', error?.message || error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
