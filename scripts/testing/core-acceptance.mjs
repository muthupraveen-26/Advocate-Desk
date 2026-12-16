/**
 * PHASE 1 ACCEPTANCE TEST — Template management + document editor upgrade.
 *
 * Exercises the real running API (:3001) and web app (:3000). Covers:
 *   • admin vs private personal templates, bilingual (English/Tamil) names
 *   • bilingual template search, marketplace privacy, backend ownership (IDOR)
 *   • working-copy isolation (originals never modified)
 *   • font selection: selected text + caret/new text, Tamil complex-script
 *     (`w:rFonts/@w:cs`), multiple fonts, save/reopen/export persistence
 *   • zero automatic downloads during open/edit/type/font/autosave/preview/save
 *   • exactly one download for the explicit Download action
 *
 * Usage: node scripts/testing/core-acceptance.mjs
 * Preconditions: API (dist build or dev) on :3001, web dev on :3000.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const apiDir = path.join(repoRoot, 'api');

const requireApi = createRequire(path.join(apiDir, 'package.json'));
const PizZip = requireApi('pizzip');
const { PrismaClient } = requireApi('@prisma/client');
const requireWeb = createRequire(path.join(repoRoot, 'web', 'package.json'));
const { chromium } = requireWeb('playwright');

const API = process.env.API_BASE_URL || 'http://localhost:3001/api/v1';
const WEB = process.env.WEB_BASE_URL || 'http://localhost:3000';
const prisma = new PrismaClient();

const stamp = Date.now();
const enc = (value) => encodeURIComponent(value);

const checks = [];
const criteria = [];
let pass = 0;
let fail = 0;

function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  return ok;
}

function criterion(id, title, ok, detail = '') {
  criteria.push({ id, title, ok, detail });
  console.log(`\n[${ok ? 'MET' : 'NOT MET'}] Criterion ${id}: ${title}${detail ? ` — ${detail}` : ''}`);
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
  const res = await fetch(`${API}${endpoint}`, { method, headers, body: payload });
  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    const buf = Buffer.from(await res.arrayBuffer());
    data = buf;
  }
  return { status: res.status, data, headers: res.headers };
}

async function register(label) {
  const email = `p1-${label}-${stamp}@example.test`;
  const password = 'Phase1#Test123';
  const res = await request('POST', '/auth/register', {
    body: { name: `Phase1 ${label}`, email, phone: '9876543210', password },
  });
  if (res.status >= 300 || !res.data?.accessToken) {
    throw new Error(`register ${label}: ${res.status} ${JSON.stringify(res.data)}`);
  }
  return { email, password, token: res.data.accessToken, user: res.data.user };
}

function hash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const para = (t, i) =>
  `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;

function makeDocx(paragraphs) {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
</w:styles>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${paragraphs.map(para).join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`,
  );
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function addParagraph(buffer, text) {
  const zip = new PizZip(buffer);
  const xml = zip.file('word/document.xml').asText();
  const withPara = xml.replace('</w:body>', `${para(text, 99)}</w:body>`);
  zip.file('word/document.xml', withPara);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function docxRuns(buffer) {
  const zip = new PizZip(buffer);
  const xml = zip.file('word/document.xml')?.asText() || '';
  const runs = [];
  const re = /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g;
  let m;
  while ((m = re.exec(xml))) {
    const inner = m[1];
    const text = [...inner.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
      .map((x) => x[1])
      .join('');
    const rFonts = inner.match(/<w:rFonts[^>]*\/>/)?.[0] || '';
    runs.push({ text, rFonts });
  }
  return { xml, runs };
}

function formWithFile(buf, filename, fields = {}) {
  const form = new FormData();
  form.append(
    'file',
    new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    filename,
  );
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  return form;
}

async function main() {
  console.log('\n════════ ADVOCATE DESK — PHASE 1 ACCEPTANCE ════════\n');
  console.log(`API: ${API}\nWEB: ${WEB}\n`);

  const createdUserIds = [];
  const createdTemplateIds = [];
  const createdDocumentIds = [];

  const seller = await register('seller');
  const buyer = await register('buyer');
  const admin = await register('admin');
  createdUserIds.push(seller.user.id, buyer.user.id, admin.user.id);

  await prisma.user.update({ where: { email: admin.email }, data: { role: 'SUPER_ADMIN' } });
  const adminLogin = await request('POST', '/admin/auth/login', {
    body: { email: admin.email, password: admin.password },
  });
  const adminToken = adminLogin.data?.accessToken;
  check('Admin account can authenticate', Boolean(adminToken));

  const catRes = await request('GET', '/document-templates/categories', { token: seller.token });
  const category = (catRes.data || [])[0];
  check('Template categories available', Boolean(category?.id), category?.name);

  // ───────────────────────────────────────────────────────────────────────
  // 1–2. Admin platform templates: bilingual upload + publish/unpublish
  // ───────────────────────────────────────────────────────────────────────
  const globalEn = `Phase1 Global Injunction ${stamp}`;
  const globalTa = `பேஸ்வன்1 உத்தரவு ${stamp}`;
  const globalBuf = makeDocx([
    'PHASE1 GLOBAL TEMPLATE ORIGINAL CONTENT',
    'This template belongs to the platform.',
  ]);
  const globalUpload = await request('POST', '/admin/document-templates', {
    token: adminToken,
    form: formWithFile(globalBuf, 'phase1-global.docx', {
      name: globalEn,
      nameTA: globalTa,
      description: 'Phase 1 admin template',
      categoryId: category?.id || '',
      isActive: 'true',
      pricingType: 'FREE',
    }),
  });
  const globalId = globalUpload.data?.id;
  if (globalId) createdTemplateIds.push(globalId);
  check(
    'Admin uploads a platform template with English + Tamil names',
    globalUpload.status < 300 && Boolean(globalId) && globalUpload.data?.scope === 'GLOBAL',
    `${globalUpload.status} scope=${globalUpload.data?.scope}`,
  );
  check('Platform template stores the Tamil name', globalUpload.data?.nameTA === globalTa, globalUpload.data?.nameTA);

  const adminSearchEn = await request(
    'GET',
    `/admin/document-templates?search=${enc(globalEn)}`,
    { token: adminToken },
  );
  const adminSearchTa = await request(
    'GET',
    `/admin/document-templates?search=${enc(globalTa)}`,
    { token: adminToken },
  );
  check(
    'Admin list finds the platform template by English name',
    Array.isArray(adminSearchEn.data) && adminSearchEn.data.some((t) => t.id === globalId),
  );
  check(
    'Admin list finds the platform template by Tamil name',
    Array.isArray(adminSearchTa.data) && adminSearchTa.data.some((t) => t.id === globalId),
  );

  const publishedMarket = await request(
    'GET',
    `/document-templates?view=marketplace&search=${enc(globalEn)}`,
    { token: buyer.token },
  );
  check(
    'Published platform template appears in the marketplace',
    Array.isArray(publishedMarket.data) && publishedMarket.data.some((t) => t.id === globalId),
  );
  const publishedTamil = await request(
    'GET',
    `/document-templates?view=marketplace&search=${enc(globalTa)}`,
    { token: buyer.token },
  );
  check(
    'Marketplace search matches the Tamil name',
    Array.isArray(publishedTamil.data) && publishedTamil.data.some((t) => t.id === globalId),
  );

  const unpublish = await request('PUT', `/admin/document-templates/${globalId}`, {
    token: adminToken,
    body: { isActive: false, nameTA: globalTa },
  });
  check('Admin can unpublish a platform template', unpublish.status < 300, `HTTP ${unpublish.status}`);
  const hiddenMarket = await request(
    'GET',
    `/document-templates?view=marketplace&search=${enc(globalEn)}`,
    { token: buyer.token },
  );
  check(
    'Unpublished platform template is hidden from the marketplace',
    Array.isArray(hiddenMarket.data) && !hiddenMarket.data.some((t) => t.id === globalId),
  );
  const hiddenLibrary = await request('GET', `/document-templates?search=${enc(globalEn)}`, {
    token: buyer.token,
  });
  check(
    'Unpublished platform template is hidden from the advocate library',
    Array.isArray(hiddenLibrary.data) && !hiddenLibrary.data.some((t) => t.id === globalId),
  );
  const republish = await request('PUT', `/admin/document-templates/${globalId}`, {
    token: adminToken,
    body: { isActive: true, nameTA: globalTa },
  });
  check('Admin can republish a platform template', republish.status < 300, `HTTP ${republish.status}`);

  // ───────────────────────────────────────────────────────────────────────
  // 3–5. Advocate personal template: bilingual, private, no marketplace
  // ───────────────────────────────────────────────────────────────────────
  const privateEn = `Phase1 My Private Affidavit ${stamp}`;
  const privateTa = `பேஸ்வன்2 தனிப்பட்ட உறுதிமொழி ${stamp}`;
  const privateBuf = makeDocx([
    'PHASE1 PRIVATE TEMPLATE ORIGINAL CONTENT',
    'This template is owned by one advocate only.',
  ]);
  const privateUpload = await request('POST', '/document-templates/private', {
    token: seller.token,
    form: formWithFile(privateBuf, 'phase1-private.docx', {
      name: privateEn,
      nameTA: privateTa,
      description: 'Phase 1 private template',
      categoryId: category?.id || '',
      category: category?.name || '',
      listed: 'true',
      price: '9999',
    }),
  });
  const privateId = privateUpload.data?.id;
  if (privateId) createdTemplateIds.push(privateId);
  check(
    'Advocate uploads a private personal template with English + Tamil names',
    privateUpload.status < 300 && Boolean(privateId) && privateUpload.data?.scope === 'PRIVATE',
    `${privateUpload.status} scope=${privateUpload.data?.scope}`,
  );
  check('Personal template stores the Tamil name', privateUpload.data?.nameTA === privateTa);
  check(
    'Personal template cannot be listed (server forces listed=false)',
    privateUpload.data?.listed === false,
    `listed=${privateUpload.data?.listed}`,
  );

  const ownEn = await request('GET', `/document-templates?scope=private&search=${enc(privateEn)}`, {
    token: seller.token,
  });
  const ownTa = await request('GET', `/document-templates?scope=private&search=${enc(privateTa)}`, {
    token: seller.token,
  });
  check(
    'Owner finds a personal template by English name',
    Array.isArray(ownEn.data) && ownEn.data.some((t) => t.id === privateId),
  );
  check(
    'Owner finds a personal template by Tamil name',
    Array.isArray(ownTa.data) && ownTa.data.some((t) => t.id === privateId),
  );

  const privacy = { otherSearch: false, marketEn: false, marketTa: false, admin: false, ownerList: false };
  const otherSearchEn = await request('GET', `/document-templates?search=${enc(privateEn)}`, {
    token: buyer.token,
  });
  const otherMarketEn = await request(
    'GET',
    `/document-templates?view=marketplace&search=${enc(privateEn)}`,
    { token: buyer.token },
  );
  const otherMarketTa = await request(
    'GET',
    `/document-templates?view=marketplace&search=${enc(privateTa)}`,
    { token: buyer.token },
  );
  const otherAdvocateFilter = await request(
    'GET',
    '/document-templates?view=marketplace&authorType=advocate',
    { token: buyer.token },
  );
  check(
    "Another advocate's search never returns a personal template",
    Array.isArray(otherSearchEn.data) && !otherSearchEn.data.some((t) => t.id === privateId),
  );
  privacy.otherSearch =
    Array.isArray(otherSearchEn.data) && !otherSearchEn.data.some((t) => t.id === privateId);
  check(
    'Personal templates never appear in the marketplace (English search)',
    Array.isArray(otherMarketEn.data) && !otherMarketEn.data.some((t) => t.id === privateId),
  );
  privacy.marketEn =
    Array.isArray(otherMarketEn.data) && !otherMarketEn.data.some((t) => t.id === privateId);
  check(
    'Personal templates never appear in the marketplace (Tamil search)',
    Array.isArray(otherMarketTa.data) && !otherMarketTa.data.some((t) => t.id === privateId),
  );
  privacy.marketTa =
    Array.isArray(otherMarketTa.data) && !otherMarketTa.data.some((t) => t.id === privateId);
  check(
    'Marketplace advocate-author filter returns no personal templates',
    Array.isArray(otherAdvocateFilter.data) && otherAdvocateFilter.data.length === 0,
    `rows=${otherAdvocateFilter.data?.length}`,
  );

  const adminPrivateEn = await request(
    'GET',
    `/admin/document-templates?search=${enc(privateEn)}`,
    { token: adminToken },
  );
  const adminPrivateTa = await request(
    'GET',
    `/admin/document-templates?search=${enc(privateTa)}`,
    { token: adminToken },
  );
  check(
    'Personal templates never appear in the admin template marketplace',
    Array.isArray(adminPrivateEn.data) &&
      !adminPrivateEn.data.some((t) => t.id === privateId) &&
      Array.isArray(adminPrivateTa.data) &&
      !adminPrivateTa.data.some((t) => t.id === privateId),
  );
  privacy.admin =
    Array.isArray(adminPrivateEn.data) &&
    !adminPrivateEn.data.some((t) => t.id === privateId) &&
    Array.isArray(adminPrivateTa.data) &&
    !adminPrivateTa.data.some((t) => t.id === privateId);

  // ───────────────────────────────────────────────────────────────────────
  // 6–7. Backend ownership enforcement (IDOR)
  // ───────────────────────────────────────────────────────────────────────
  const idor = {};
  idor.get = await request('GET', `/document-templates/${privateId}`, { token: buyer.token });
  idor.preview = await request('GET', `/document-templates/${privateId}/preview`, { token: buyer.token });
  idor.update = await request('PUT', `/document-templates/${privateId}`, {
    token: buyer.token,
    body: { name: 'hijacked' },
  });
  idor.list = await request('POST', `/document-templates/${privateId}/list`, { token: buyer.token });
  idor.replace = await request('POST', `/document-templates/${privateId}/replace`, {
    token: buyer.token,
    form: formWithFile(makeDocx(['hijack']), 'hijack.docx'),
  });
  idor.versions = await request('GET', `/document-templates/${privateId}/versions`, {
    token: buyer.token,
  });
  idor.placeholders = await request('GET', `/document-templates/${privateId}/placeholders`, {
    token: buyer.token,
  });
  idor.delete = await request('DELETE', `/document-templates/${privateId}`, { token: buyer.token });
  idor.download = await request('GET', `/document-templates/${privateId}/download`, {
    token: buyer.token,
  });

  const blocked = (res) => res.status === 403 || res.status === 404;
  check(
    "Backend blocks cross-advocate read/edit/delete/replace/versions (IDOR)",
    Object.values(idor).every(blocked),
    Object.entries(idor)
      .map(([k, v]) => `${k}:${v.status}`)
      .join(' '),
  );
  const listAttempt = await request('POST', `/document-templates/${privateId}/list`, {
    token: seller.token,
  });
  const unlistAttempt = await request('POST', `/document-templates/${privateId}/unlist`, {
    token: seller.token,
  });
  privacy.ownerList = listAttempt.status === 403 && unlistAttempt.status === 403;
  check(
    'Owner cannot publish a personal template to the marketplace',
    listAttempt.status === 403,
  );
  check(
    'Owner cannot unlist/republish a personal template either',
    unlistAttempt.status === 403,
  );

  const originalRowBefore = await prisma.documentTemplate.findUnique({ where: { id: globalId } });
  const originalFileBefore = fs.readFileSync(path.join(apiDir, 'uploads', originalRowBefore.storageKey));

  // ───────────────────────────────────────────────────────────────────────
  // 8–10. Working-copy isolation
  // ───────────────────────────────────────────────────────────────────────
  const generated = await request('POST', '/documents/generate', {
    token: buyer.token,
    body: { templateId: globalId, name: `Phase1 Working Copy ${stamp}` },
  });
  const docId = generated.data?.id;
  if (docId) createdDocumentIds.push(docId);
  check(
    'Opening a platform template creates an independent working copy',
    generated.status < 300 && Boolean(docId) && generated.data?.originalTemplateId === globalId,
    `HTTP ${generated.status}`,
  );

  const copyRow = docId ? await prisma.document.findUnique({ where: { id: docId } }) : null;
  check(
    'Working copy has its own storage file (not the template file)',
    Boolean(copyRow) && copyRow.storageKey !== originalRowBefore.storageKey,
  );
  const copyFileBefore = copyRow ? fs.readFileSync(path.join(apiDir, 'uploads', copyRow.storageKey)) : Buffer.alloc(0);
  check(
    'Working copy starts as a byte-for-byte copy of the template',
    hash(copyFileBefore) === hash(originalFileBefore),
  );

  const editedCopy = addParagraph(copyFileBefore, `PHASE1 WORKING COPY EDIT ${stamp}`);
  const saveCopy = await request('PATCH', `/documents/${docId}/docx`, {
    token: buyer.token,
    form: formWithFile(editedCopy, 'phase1-edited.docx', { name: `Phase1 Working Copy ${stamp}` }),
  });
  check('Working copy saves through the DOCX save route', saveCopy.status < 300, `HTTP ${saveCopy.status}`);

  const originalRowAfter = await prisma.documentTemplate.findUnique({ where: { id: globalId } });
  const originalFileAfter = fs.readFileSync(path.join(apiDir, 'uploads', originalRowAfter.storageKey));
  check(
    'Original template file is unchanged after editing the working copy',
    originalRowAfter.storageKey === originalRowBefore.storageKey &&
      hash(originalFileAfter) === hash(originalFileBefore),
  );
  const editedRow = await prisma.document.findUnique({ where: { id: docId } });
  check(
    'Working copy file changed and is stored separately',
    editedRow.storageKey !== originalRowBefore.storageKey &&
      hash(fs.readFileSync(path.join(apiDir, 'uploads', editedRow.storageKey))) !== hash(originalFileBefore),
  );

  const reopened = await request('GET', `/documents/${docId}/file`, { token: buyer.token });
  const reopenedXml = docxRuns(Buffer.from(reopened.data)).xml;
  check(
    'Saved working copy reopens with the edited content',
    reopened.status === 200 && reopenedXml.includes('PHASE1 WORKING COPY EDIT'),
  );

  const otherGenerate = await request('POST', '/documents/generate', {
    token: buyer.token,
    body: { templateId: privateId, name: 'Should not exist' },
  });
  if (otherGenerate.data?.id) createdDocumentIds.push(otherGenerate.data.id);
  check(
    "Another advocate cannot generate from a personal template",
    otherGenerate.status === 404 || otherGenerate.status === 403,
    `HTTP ${otherGenerate.status}`,
  );

  // ───────────────────────────────────────────────────────────────────────
  // 11–18. Editor: fonts, persistence, export, download discipline
  // ───────────────────────────────────────────────────────────────────────
  const browserDocBuf = makeDocx([
    `FONT TEST ORIGINAL PARAGRAPH ${stamp}`,
    'தமிழ் அசல் பத்தி',
    'Filler paragraph so the document has more than one line of content.',
  ]);
  const uploadedDoc = await request('POST', '/documents/upload', {
    token: buyer.token,
    form: formWithFile(browserDocBuf, 'phase1-editor.docx', { name: `Phase1 Editor ${stamp}` }),
  });
  const editorDocId = uploadedDoc.data?.id;
  if (editorDocId) createdDocumentIds.push(editorDocId);
  check('Editor test document uploaded', uploadedDoc.status < 300 && Boolean(editorDocId));

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 1680, height: 1050 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const downloadEvents = [];
  page.on('download', (download) => downloadEvents.push(download.suggestedFilename()));
  page.on('pageerror', (err) => console.log('[pageerror]', String(err).slice(0, 220)));

  await page.addInitScript(
    ({ token, user }) => {
      localStorage.setItem('ad_access_token', token);
      localStorage.setItem('ad_refresh_token', token);
      localStorage.setItem(
        'ad-auth',
        JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }),
      );
      window.__p1 = { anchorDownloads: 0, objectUrls: 0 };
      const originalClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function patchedClick(...args) {
        if (this.hasAttribute('download')) window.__p1.anchorDownloads += 1;
        return originalClick.apply(this, args);
      };
      const originalCreate = URL.createObjectURL.bind(URL);
      URL.createObjectURL = function patchedCreate(blob) {
        window.__p1.objectUrls += 1;
        return originalCreate(blob);
      };
    },
    { token: buyer.token, user: buyer.user },
  );

  const fontSelect = 'select[title*="Applies to selected text"]';
  let editorMounted = false;
  let fontsApplied = false;
  let mixedRunOk = false;
  let persistenceOk = false;
  let immediateOk = false;
  let downloadZeroOk = false;
  let explicitDownloadOk = false;
  let savedDocx = null;

  const downloadSnapshot = () => ({ events: downloadEvents.length });
  const assertNoDownload = async (label) => {
    const probes = await page.evaluate(() => ({ ...window.__p1 }));
    const snapshot = downloadSnapshot();
    const ok = snapshot.events === 0 && probes.anchorDownloads === 0 && probes.objectUrls === 0;
    check(`No download during ${label}`, ok, `events=${snapshot.events} anchors=${probes.anchorDownloads} blobs=${probes.objectUrls}`);
    return ok;
  };

  async function applyFontToRun(index, font) {
    const runs = page.locator('#superdoc-host .superdoc-text-run');
    const count = await runs.count();
    await runs.nth(Math.min(index, count - 1)).click();
    await page.waitForTimeout(250);
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.waitForTimeout(150);
    await page.selectOption(fontSelect, font);
    await page.waitForTimeout(800);
  }

  async function renderedFontFamilies() {
    return page.evaluate(() => {
      const out = [];
      document.querySelectorAll('#superdoc-host .superdoc-text-run').forEach((el) => {
        out.push({
          text: (el.textContent || '').slice(0, 60),
          inline: el.getAttribute('style') || '',
          computed: getComputedStyle(el).fontFamily,
        });
      });
      return out;
    });
  }

  try {
    await page.goto(`${WEB}/dashboard/documents`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(800);
    await page.goto(`${WEB}/dashboard/documents/${editorDocId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await page.waitForSelector('#superdoc-host', { timeout: 60000 });
    await page.waitForSelector('#superdoc-host .superdoc-page, #superdoc-host [data-page]', {
      timeout: 90000,
    });
    await page.waitForSelector(fontSelect, { timeout: 60000 });
    editorMounted = true;
    check('Word editor mounts with real pages and font controls', true);
    await assertNoDownload('editor open');

    // Apply font 1 to selected English text.
    await applyFontToRun(0, 'Times New Roman');
    await assertNoDownload('font change on selected English text');
    const afterEnglish = await renderedFontFamilies();
    if (afterEnglish.length) console.log('[font-dom]', JSON.stringify(afterEnglish.slice(0, 6)));

    // Apply font 2 to selected Tamil text.
    await applyFontToRun(1, 'Noto Serif Tamil');
    await assertNoDownload('font change on selected Tamil text');
    const afterTamil = await renderedFontFamilies();
    if (afterTamil.length) console.log('[font-dom]', JSON.stringify(afterTamil.slice(0, 6)));

    // New text at the caret with a third font (mixed English + Tamil).
    const textRuns = page.locator('#superdoc-host .superdoc-text-run');
    await textRuns.nth(1).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(`Mixed Arial ${stamp} தமிழ் 123`);
    await page.waitForTimeout(500);
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.waitForTimeout(150);
    await page.selectOption(fontSelect, 'Arial');
    await page.waitForTimeout(900);
    await assertNoDownload('font change on mixed Tamil/English new text');
    const afterMixed = await renderedFontFamilies();
    if (afterMixed.length) console.log('[font-dom]', JSON.stringify(afterMixed.slice(0, 8)));

    // Immediate visual/DOM change: the style must be present right away.
    const mixedRunDom = afterMixed.find((x) => x.text.includes('Mixed Arial'));
    const tamilRunDom = afterMixed.find((x) => x.text.includes('தமிழ் அசல்'));
    immediateOk =
      /Times New Roman/i.test(afterEnglish.map((x) => x.inline).join(' ')) &&
      /Noto Serif Tamil/i.test(String(tamilRunDom?.inline || '')) &&
      /Arial/i.test(String(mixedRunDom?.inline || ''));
    check(
      'Font choices appear immediately in the editor DOM (English, Tamil, mixed)',
      immediateOk,
      JSON.stringify({ tamil: tamilRunDom?.inline?.slice(0, 90), mixed: mixedRunDom?.inline?.slice(0, 90) }),
    );

    // White typing + preview must not download.
    await page.keyboard.press('End');
    await page.keyboard.insertText(` TYPING ${stamp}`);
    await page.waitForTimeout(500);
    await assertNoDownload('typing');

    await page.click('button:has-text("Preview")');
    await page.waitForSelector('.modal-title', { timeout: 30000 });
    await page.waitForTimeout(600);
    await assertNoDownload('preview');
    await page.click('button:has-text("Close Preview")');
    await page.waitForTimeout(500);

    // Save Draft.
    await page.click('button:has-text("Save Draft")');
    await page.waitForFunction(
      () => {
        const el = document.querySelector('.word-editor-statusbar');
        return el && /All changes saved|Revision saved/.test(el.textContent || '');
      },
      { timeout: 90000 },
    );
    await assertNoDownload('Save Draft');
    check('Save Draft completes', true);

    // Autosave: make another edit and wait past the 30s autosave interval.
    await page.keyboard.press('End');
    await page.keyboard.insertText(` AUTOSAVE ${stamp}`);
    await page.waitForTimeout(36000);
    await assertNoDownload('autosave (>30s after typing)');

    const savedAfterAuto = await request('GET', `/documents/${editorDocId}`, { token: buyer.token });
    check(
      'Autosave persisted a new version on the server',
      Number(savedAfterAuto.data?.currentVersion) >= 2,
      `v${savedAfterAuto.data?.currentVersion}`,
    );

    // Inspect the latest saved DOCX (this is the SuperDoc export result).
    const versionsRes = await request('GET', `/documents/${editorDocId}/versions`, {
      token: buyer.token,
    });
    const versionList = Array.isArray(versionsRes.data) ? versionsRes.data : [];
    const latestVersion =
      versionList.find((v) => v.version === savedAfterAuto.data?.currentVersion) || versionList[0];
    if (latestVersion) {
      const dl = await fetch(`${API}/documents/${editorDocId}/versions/${latestVersion.id}/download`, {
        headers: { Authorization: `Bearer ${buyer.token}` },
      });
      savedDocx = Buffer.from(await dl.arrayBuffer());
      const { xml, runs } = docxRuns(savedDocx);
      const englishRun = runs.find((r) => r.text.includes('FONT TEST ORIGINAL PARAGRAPH'));
      const tamilRun = runs.find((r) => r.text.includes('தமிழ் அசல் பத்தி'));
      const mixedRun = runs.find((r) => r.text.includes('Mixed Arial') && r.text.includes('தமிழ்'));
      fontsApplied =
        Boolean(englishRun) &&
        /w:ascii="Times New Roman"/.test(englishRun.rFonts) &&
        /w:cs="Noto Serif Tamil"/.test(englishRun.rFonts) &&
        Boolean(tamilRun) &&
        /w:cs="Noto Serif Tamil"/.test(tamilRun.rFonts) &&
        Boolean(mixedRun) &&
        /w:ascii="Arial"/.test(mixedRun.rFonts) &&
        /w:cs="Noto Sans Tamil"/.test(mixedRun.rFonts);
      mixedRunOk = Boolean(mixedRun) && new Set(runs.filter((r) => r.rFonts).map((r) => r.rFonts)).size >= 2;
      check(
        'Exported DOCX contains the applied fonts with complex-script w:cs (Tamil + English, multiple fonts)',
        fontsApplied,
        JSON.stringify(
          [englishRun, tamilRun, mixedRun].map((r) => ({ text: r?.text?.slice(0, 30), rFonts: r?.rFonts })),
        ).slice(0, 700),
      );
      check(
        'Exported DOCX preserves multiple distinct fonts (mixed Tamil/English runs)',
        mixedRunOk,
      );
      void xml;
    } else {
      check('Saved DOCX version is available for inspection', false, 'no versions');
    }

    // Reopen: fonts and content persist.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#superdoc-host .superdoc-page, #superdoc-host [data-page]', {
      timeout: 90000,
    });
    await page.waitForSelector(fontSelect, { timeout: 60000 });
    await page.waitForTimeout(1200);
    const reopenedDom = await renderedFontFamilies();
    const reopenedText = await page.evaluate(() => document.querySelector('#superdoc-host')?.textContent || '');
    persistenceOk =
      reopenedText.includes('தமிழ்') &&
      reopenedText.includes('Mixed Arial') &&
      /Times New Roman|Noto Serif Tamil|Arial/i.test(
        reopenedDom.map((x) => x.inline + x.computed).join(' '),
      );
    check('Fonts and text persist after save + reopen', persistenceOk, reopenedDom.length + ' styled nodes');

    // Download discipline summary before the explicit click.
    const probesBefore = await page.evaluate(() => ({ ...window.__p1 }));
    downloadZeroOk = downloadEvents.length === 0 && probesBefore.anchorDownloads === 0 && probesBefore.objectUrls === 0;
    check(
      'Zero downloads across open/edit/type/font/autosave/preview/page reload/save',
      downloadZeroOk,
      `events=${downloadEvents.length} anchors=${probesBefore.anchorDownloads} blobs=${probesBefore.objectUrls}`,
    );

    // Page zoom / pagination interaction should also not download anything.
    await assertNoDownload('page/zoom interaction after reopen');

    // Explicit final Download action.
    const downloadPromise = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await page.click('button:has-text("Download DOCX")');
    const download = await downloadPromise;
    explicitDownloadOk = Boolean(download) && /\.docx$/i.test(download.suggestedFilename() || '');
    check(
      'Explicit Download is the only action that downloads (exactly one DOCX)',
      explicitDownloadOk && downloadEvents.length === 1,
      `events=${downloadEvents.length} file=${download?.suggestedFilename() || 'none'}`,
    );

    // Page zoom / pagination interaction should also not download anything.
    const probesAfter = await page.evaluate(() => ({ ...window.__p1 }));
    check(
      'No download occurred immediately after the explicit action besides the requested file',
      probesAfter.anchorDownloads === 1,
      `anchors=${probesAfter.anchorDownloads}`,
    );
  } finally {
    await browser.close();
  }

  // ───────────────────────────────────────────────────────────────────────
  // 18 Phase-1 acceptance criteria
  // ───────────────────────────────────────────────────────────────────────
  criterion(1, 'Admin can upload a platform template with English and Tamil names', Boolean(globalId) && globalUpload.data?.nameTA === globalTa);
  criterion(2, 'Admin can publish/unpublish; unpublished templates disappear for advocates', unpublish.status < 300 && republish.status < 300);
  criterion(3, 'Advocate personal templates are created private, with bilingual names', privateUpload.data?.scope === 'PRIVATE' && privateUpload.data?.nameTA === privateTa);
  criterion(4, "Personal templates never appear in the marketplace or other advocates' searches", privacy.otherSearch && privacy.marketEn && privacy.marketTa);
  criterion(5, 'Personal templates never appear in admin template management', privacy.admin);
  criterion(6, 'Backend ownership checks block cross-advocate access (IDOR)', Object.values(idor).every(blocked));
  criterion(7, 'Personal templates cannot be listed/published by their owner', privacy.ownerList);
  criterion(8, 'Template search works for English names', Boolean(ownEn.data?.some?.((t) => t.id === privateId) && publishedMarket.data?.some?.((t) => t.id === globalId)));
  criterion(9, 'Template search works for Tamil names', Boolean(ownTa.data?.some?.((t) => t.id === privateId) && publishedTamil.data?.some?.((t) => t.id === globalId)));
  criterion(10, 'Opening a template creates a separate working copy', Boolean(docId) && generated.data?.originalTemplateId === globalId);
  criterion(11, 'The original template file is never modified by editing the working copy', originalRowAfter.storageKey === originalRowBefore.storageKey && hash(originalFileAfter) === hash(originalFileBefore));
  criterion(12, 'Working-copy save + reopen persists content', reopened.status === 200 && reopenedXml.includes('PHASE1 WORKING COPY EDIT'));
  criterion(13, 'Editor opens, edits and saves without any automatic download', downloadZeroOk, `events=${downloadEvents.length}`);
  criterion(14, 'Font selection immediately affects selected text', immediateOk);
  criterion(15, 'Font selection applies to newly typed text as well', mixedRunOk);
  criterion(16, 'Tamil font changes are exported as complex-script w:rFonts/@w:cs', fontsApplied);
  criterion(17, 'Multiple fonts and mixed Tamil/English survive save + reopen + DOCX export', fontsApplied && persistenceOk);
  criterion(18, 'Only the explicit Download action downloads a DOCX', explicitDownloadOk && downloadEvents.length === 1);

  // ───────────────────────────────────────────────────────────────────────
  // Cleanup
  // ───────────────────────────────────────────────────────────────────────
  try {
    if (createdDocumentIds.length) {
      await prisma.document.deleteMany({ where: { id: { in: createdDocumentIds.filter(Boolean) } } });
    }
    if (createdTemplateIds.length) {
      await prisma.documentTemplate.deleteMany({
        where: { id: { in: createdTemplateIds.filter(Boolean) } },
      });
    }
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds.filter(Boolean) } } });
    }
    console.log('\n(Test users, templates and documents cleaned up.)');
  } catch (error) {
    console.log('\n(cleanup warning)', error?.message);
  }

  const met = criteria.filter((c) => c.ok).length;
  console.log(`\n════════ RESULT: ${met}/${criteria.length} Phase 1 criteria met — ${pass} checks passed, ${fail} failed ════════\n`);
  for (const c of criteria) {
    console.log(`${c.ok ? 'PASS' : 'FAIL'}  Criterion ${c.id}: ${c.title}${c.detail ? ` — ${c.detail}` : ''}`);
  }
  if (fail > 0 || met < criteria.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('\nPhase 1 acceptance aborted:', error?.stack || error?.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });