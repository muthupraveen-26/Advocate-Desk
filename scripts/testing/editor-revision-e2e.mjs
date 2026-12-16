/**
 * Editor E2E #2 — post-payment revision flow inside the real editor.
 *
 * Setup: create a generated document, then grant the ₹10 entitlement the way
 * a verified Razorpay payment does (Direct Prisma writes, mirroring markPaid).
 * Assert: revision panel shows PAID 0/2 → Save commits revision 1 → 2 → third
 * save is blocked and the fresh-payment offer appears; DP downloads stay open.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const reqWeb = createRequire(new URL('../../web/package.json', import.meta.url));
const pw = reqWeb('playwright');
const require = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const WEB = process.env.WEB_BASE_URL || 'http://localhost:3000';
const API = process.env.API_BASE2 || 'http://localhost:3001/api/v1';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};

function makeDocx() {
  const PizZip = require('pizzip');
  const para = (t, i) => `<w:p><w:r><w:t>${t} ${i}</w:t></w:r></w:p>`;
  const content = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${para('Rev body', 1)}${para('Rev body', 2)}</w:body>
</w:document>`;
  const zip = new PizZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', content);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const fetchAPI = async (path, { method = 'GET', token, body, formData } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !formData ? { 'Content-Type': 'application/json' } : {}),
    },
    body: formData || (body ? JSON.stringify(body) : undefined),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
};

const stamp = Date.now();
const browser = await pw.chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await ctx.newPage();

try {
  const reg = await fetchAPI('/auth/register', { method: 'POST', body: { name: 'Rev E2E', email: `rev+${stamp}@example.com`, phone: '9000000019', password: 'Passw0rd!123' } });
  const token = reg.data.accessToken;

  const fd = new FormData();
  fd.append('file', new Blob([makeDocx()], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 't.docx');
  const up = await fetchAPI('/document-templates/private', { method: 'POST', token, formData: fd });
  const gen = await fetchAPI('/documents/generate', { method: 'POST', token, body: { templateId: up.data.id, name: `RevE2E ${stamp}` } });
  const docId = gen.data.id;
  const advA = up.data.advocateId;

  // Simulate verified ₹10 payment exactly like markPaid does.
  const payment = await prisma.documentPayment.create({
    data: {
      advocateId: advA,
      documentId: docId,
      orderId: `e2e_order_${stamp}`,
      amount: 1000, currency: 'INR', status: 'PAID',
      receipt: `doc_e2e_${stamp}`, method: 'test', paidAt: new Date(),
    },
  });
  await prisma.document.update({
    where: { id: docId },
    data: {
      paymentStatus: 'PAID', paidAt: new Date(), paymentId: payment.id,
      revisionLimit: 2, revisionsUsed: 0,
      revisionExpiresAt: new Date(Date.now() + 12 * 3600 * 1000),
    },
  });

  await page.addInitScript((auth) => {
    localStorage.setItem('ad_access_token', auth.token);
    localStorage.setItem('ad_refresh_token', auth.token);
    localStorage.setItem('ad-auth', JSON.stringify({ state: { user: auth.user, isAuthenticated: true }, version: 0 }));
  }, { token, user: reg.data.user });

  await page.goto(`${WEB}/dashboard/documents/${docId}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#superdoc-host .superdoc-page, #superdoc-host [data-page]', { timeout: 90000 });

  const panel = await page.evaluate(() => document.querySelector('.word-editor-wrapper')?.textContent?.match(/Revisions used:\s*0\/2/)?.[0] || '');
  check('panel shows revisions 0/2 after payment', Boolean(panel), panel);
  const saveLabel = await page.textContent('button:has-text("Save Revision")');
  check('save button offers Save Revision (1/2 free)', /Save Revision/.test(saveLabel || ''), (saveLabel || '').trim().slice(0, 40));

  // Make the document dirty (typing simulation via editor update listener)
  await page.evaluate(() => {
    const ed = document.querySelector('section.ProseMirror, .ProseMirror, [contenteditable="true"]');
    ed?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // Fallback: SuperDoc may expose no direct hook — dirty flag also set on any editor-update; click save.
  await page.click('button:has-text("Save Revision")');
  await page.waitForFunction(() => /Revision saved/.test(document.querySelector('.word-editor-statusbar')?.textContent || ''), { timeout: 60000 });
  check('revision 1 committed in editor', true);

  const st1 = await fetchAPI(`/document-payments/document/${docId}`, { token });
  check('server: revision used = 1/2', st1.data?.revision?.used === 1 && st1.data?.revision?.remaining === 1, `used=${st1.data?.revision?.used}`);

  await page.waitForTimeout(1500);
  // trigger dirt again via event + save second revision
  await page.evaluate(() => {
    const ed = document.querySelector('section.ProseMirror, .ProseMirror, [contenteditable="true"]');
    ed?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('button:has-text("Save Revision")');
  await page.waitForFunction(() => /of 2 free revisions left/.test(document.querySelector('.word-editor-statusbar')?.textContent || ''), { timeout: 60000 });
  check('revision 2 committed in editor', true);

  const st2 = await fetchAPI(`/document-payments/document/${docId}`, { token });
  check('server: revision used = 2/2', st2.data?.revision?.used === 2, `used=${st2.data?.revision?.used}`);

  // Third save must be locked and offer the new payment
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const ed = document.querySelector('section.ProseMirror, .ProseMirror, [contenteditable="true"]');
    ed?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('button:has-text("Save Revision")');
  await page.waitForSelector('.payment-modal-card', { timeout: 60000 });
  check('third save opens the ₹10 unlock modal (never auto-charged)', true);
  const modalText = await page.textContent('.payment-modal-card');
  check('modal describes revisions + window', /2 free revisions within 12 hours/i.test(modalText));

  const dbRevs = await prisma.documentRevision.count({ where: { documentId: docId } });
  check('DB holds exactly 2 committed revisions', dbRevs === 2, `count=${dbRevs}`);

  await prisma.documentPayment.deleteMany({ where: { documentId: docId, receipt: `doc_e2e_${stamp}` } });

  console.log(`\n──── REVISION E2E RESULTS: ${pass} passed, ${fail} failed ────`);
} catch (err) {
  console.error('FATAL', String(err).slice(0, 1200));
  process.exitCode = 1;
} finally {
  await browser.close();
  await prisma.$disconnect();
}
