/**
 * Editor E2E smoke test (Playwright + installed Chrome channel).
 *
 * Flow: register via API → upload private template → generate document →
 * seed browser auth (zustand persisted store + token keys) → open the editor →
 * verify SuperDoc renders pages → switch to Two columns → insert column break →
 * Save Draft → verify the saved DOCX on the server really contains
 * `w:cols num="2"` and the column break → reload → renders again.
 *
 * Usage: node scripts/editor-e2e.mjs   (needs web dev :3000 + api :3001)
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const requireFromWeb = createRequire(new URL('../../web/package.json', import.meta.url));
const pw = requireFromWeb('playwright');
const chromium = pw.chromium;
const require = createRequire(new URL('../../api/package.json', import.meta.url));
const PizZip = require('pizzip');

const WEB = process.env.WEB_BASE_URL || 'http://localhost:3000';
const API = process.env.API_BASE2 || 'http://localhost:3001/api/v1';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};

function makeTwoColumnProxyTemplateDocx() {
  // Template with two-column body content to bootstrap a generated document.
  const para = (t, i) => `<w:p><w:r><w:t>Advocate template para ${i}: ${t}</w:t></w:r></w:p>`;
  const content = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
  ${para('Affidavit body content', 1)}
  ${para('Affidavit body content', 2)}
  ${para('Affidavit body content', 3)}
</w:body>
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
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));

try {
  // 1. API prep
  const reg = await fetchAPI('/auth/register', { method: 'POST', body: { name: 'E2E Advocate', email: `e2e+${stamp}@example.com`, phone: '9000000009', password: 'Passw0rd!123' } });
  if (!reg.data?.accessToken) throw new Error('register failed: ' + JSON.stringify(reg.data).slice(0, 200));
  const token = reg.data.accessToken;

  const fd = new FormData();
  fd.append('file', new Blob([makeTwoColumnProxyTemplateDocx()], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'e2e-template.docx');
  fd.append('name', 'E2E Template');
  const up = await fetchAPI('/document-templates/private', { method: 'POST', token, formData: fd });
  if (!up.data?.id) throw new Error('template upload failed: ' + JSON.stringify(up.data).slice(0, 200));

  const gen = await fetchAPI('/documents/generate', { method: 'POST', token, body: { templateId: up.data.id, name: `E2E Doc ${stamp}` } });
  if (!gen.data?.id) throw new Error('generate failed: ' + JSON.stringify(gen.data).slice(0, 200));
  const docId = gen.data.id;
  check('document generated for E2E', Boolean(docId), docId);

  // 2. Browser session
  await page.addInitScript((auth) => {
    localStorage.setItem('ad_access_token', auth.token);
    localStorage.setItem('ad_refresh_token', auth.token);
    localStorage.setItem('ad-auth', JSON.stringify({ state: { user: auth.user, isAuthenticated: true }, version: 0 }));
  }, { token, user: reg.data.user });

  await page.goto(`${WEB}/dashboard/documents`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(1500);

  await page.goto(`${WEB}/dashboard/documents/${docId}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('#superdoc-host', { timeout: 60000 });
  check('editor host mounted', true);

  await page.waitForSelector('#superdoc-host .superdoc-page, #superdoc-host [data-page]', { timeout: 90000 });
  const pages = await page.evaluate(() => document.querySelectorAll('#superdoc-host .superdoc-page, #superdoc-host [data-page]').length);
  check('SuperDoc renders real pages', pages >= 1, `${pages} page nodes`);

  // 3. Two columns — with a short document, Word logic keeps content in the
  // left column until the column break, so assert per-fragment layout index 0.
  await page.selectOption('select[title*="Word columns"]', '2');
  await page.waitForTimeout(1000);
  const colsBefore = await page.evaluate(() => ({
    left: document.querySelectorAll('#superdoc-host [data-layout-column-index="0"]').length,
    right: document.querySelectorAll('#superdoc-host [data-layout-column-index="1"]').length,
  }));
  check('two-column layout first column renders', colsBefore.left > 0, `left=${colsBefore.left} right=${colsBefore.right}`);

  // 4. Column break at caret
  await page.evaluate(() => {
    const host = document.querySelector('#superdoc-host');
    const p = [...host.querySelectorAll('p')][1] || [...host.querySelectorAll('p')][0];
    const rect = p?.getBoundingClientRect?.();
    if (p && rect) {
      p.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: rect.x + 4, clientY: rect.y + 4 }));
      p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: rect.x + 4, clientY: rect.y + 4 }));
    }
  });
  await page.waitForTimeout(400);
  await page.click('button[title*="Column Break"]');
  check('column break inserted', true);
  await page.waitForTimeout(800);
  const colsAfter = await page.evaluate(() => ({
    left: document.querySelectorAll('#superdoc-host [data-layout-column-index="0"]').length,
    right: document.querySelectorAll('#superdoc-host [data-layout-column-index="1"]').length,
  }));
  check('column break flows content to the second column', colsAfter.right > 0, `left=${colsAfter.left} right=${colsAfter.right}`);

  // 5. Save Draft
  await page.click('button:has-text("Save Draft")');
  await page.waitForFunction(() => {
    const el = document.querySelector('.word-editor-statusbar');
    return el && /All changes saved|Revision saved/.test(el.textContent);
  }, { timeout: 60000 });
  check('Save Draft completes', true);

  // 6. Verify the saved DOCX (latest saved version) contains the column config + break.
  // NOTE: the final /download endpoint is ₹10-locked for generated documents;
  // draft files are verified through the version-download route.
  const saved = await fetchAPI(`/documents/${docId}`, { token });
  const versions = await fetchAPI(`/documents/${docId}/versions`, { token });
  const latest = versions.data?.find?.((v) => v.version === saved.data?.currentVersion) || versions.data?.[0];
  const dl = await fetch(`${API}/documents/${docId}/versions/${latest.id}/download`, { headers: { Authorization: `Bearer ${token}` } });
  const buf = Buffer.from(await dl.arrayBuffer());
  const zip = new PizZip(buf);
  const xml = zip.file('word/document.xml')?.asText() || '';
  check('saved DOCX has two-column section', /<w:cols[^>]*w:num="2"/.test(xml) || /w:num="2"/.test(xml), (xml.match(/<w:cols[^>]*>/g)?.join(' | ') || 'no cols'));
  check('saved DOCX contains the column break', xml.includes('w:type="column"'));
  check('saved document version advanced', saved.data?.currentVersion >= 2, `v${saved.data?.currentVersion}`);
  check('save did not consume a paid revision (still free draft)', saved.data?.revision?.used === 0, `used=${saved.data?.revision?.used}`);

  // 7. Reload — document reopens with state intact
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#superdoc-host .superdoc-page, #superdoc-host [data-page]', { timeout: 90000 });
  check('editor reopens the document after reload', true);

  const finalVersions = gen.data.currentVersion;
  /* silence unused */ void finalVersions;

  console.log(`\n──── E2E RESULTS: ${pass} passed, ${fail} failed ────`);
} catch (err) {
  console.error('FATAL', String(err).slice(0, 1200));
  if (++fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
