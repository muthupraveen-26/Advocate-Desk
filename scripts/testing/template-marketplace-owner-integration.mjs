/**
 * Owner-marketplace integration + privacy test.
 *
 * Verifies, against a running API:
 *   1. Advocate A uploads a personal template in My Templates.
 *   2. It appears in A's My Templates.
 *   3. It also appears in A's Template Marketplace (same record, no duplicate).
 *   4. A opens it from the marketplace and gets an independent working copy.
 *   5. A saves an edited working copy.
 *   6. A reopens the saved working copy.
 *   7. The original uploaded template file is unchanged.
 *   8. Advocate B can never see or access A's personal template.
 *   9. Replacing the template keeps one marketplace entry (version bumped).
 *  10. Archiving/deleting removes it from the marketplace.
 *  11. Admin templates remain visible under the existing rules.
 *  12. Existing payment restrictions still lock downloads before payment.
 *
 * Test users/templates/documents created here are removed in `finally`.
 *
 * Usage: node scripts/owner-marketplace-integration.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const apiDir = path.join(repoRoot, 'api');
const uploadsDir = path.join(apiDir, 'uploads');
const require = createRequire(path.join(apiDir, 'package.json'));
const { PrismaClient } = require('@prisma/client');

const BASE = process.env.API_BASE || 'http://localhost:3001/api/v1';
const stamp = Date.now();
const prisma = new PrismaClient();

const results = [];
const createdUserIds = [];
const createdTemplateIds = [];
const createdDocumentIds = [];
const createdStorageKeys = new Set();

function ok(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  PASS ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail = '') {
  results.push({ name, ok: false, detail });
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
}
function check(condition, name, detail = '') {
  if (condition) ok(name, detail);
  else fail(name, detail);
}
const hash = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const fileHash = (key) => hash(fs.readFileSync(path.join(uploadsDir, key)));

async function request(method, endpoint, { token, body, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${endpoint}`, { method, headers, body: payload });
  if (raw) return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function register(label) {
  const email = `owner-mkt-${label}-${stamp}@example.test`;
  const password = 'Marketplace#Test123';
  const res = await request('POST', '/auth/register', {
    body: { name: `Owner ${label}`, email, phone: '9876543210', password },
  });
  if (res.status >= 300) throw new Error(`register ${label}: ${res.status} ${JSON.stringify(res.data)}`);
  createdUserIds.push(res.data.user.id);
  return { email, password, token: res.data.accessToken, userId: res.data.user.id };
}

function findFixture() {
  const stack = [uploadsDir];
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

async function uploadTemplate(token, name, filePath) {
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(filePath)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), path.basename(filePath));
  fd.append('name', name);
  fd.append('nameTA', 'சோதனை வார்ப்புரு');
  fd.append('description', 'Owner marketplace integration test template.');
  const res = await request('POST', '/document-templates/private', { token, form: fd });
  if (res.status >= 300) throw new Error(`upload: ${res.status} ${JSON.stringify(res.data)}`);
  createdTemplateIds.push(res.data.id);
  createdStorageKeys.add(res.data.storageKey);
  return res.data;
}

async function main() {
  console.log('\n=== Advocate Desk — owner marketplace integration test ===\n');
  const fixture = findFixture();

  // 1. Upload as Advocate A.
  const a = await register('a');
  const b = await register('b');
  const categories = await request('GET', '/document-templates/categories', { token: a.token });
  const category = (categories.data || [])[0] || null;

  const templateName = `Owner Private Template ${stamp}`;
  const uploaded = await uploadTemplate(a.token, templateName, fixture);
  const templateId = uploaded.id;
  check(Boolean(templateId), '1. Advocate A uploads a personal template', uploaded.name);
  check(uploaded.isOwner === true && uploaded.ownership === 'PERSONAL', 'Upload response marks the template as A-owned');

  const originalRowBefore = await prisma.documentTemplate.findUnique({ where: { id: templateId } });
  const originalHashBefore = fileHash(originalRowBefore.storageKey);

  // 2. My Templates.
  const mine = await request('GET', '/document-templates?scope=private', { token: a.token });
  check(Array.isArray(mine.data) && mine.data.some((t) => t.id === templateId), '2. It appears in A’s My Templates');

  // 3. A's marketplace, same record.
  const aMarket = await request('GET', `/document-templates?view=marketplace&search=${encodeURIComponent(templateName)}`, { token: a.token });
  const aRows = (aMarket.data || []).filter((t) => t.id === templateId);
  check(aRows.length === 1, '3. It appears in A’s Template Marketplace exactly once');
  check((aMarket.data || []).filter((t) => t.name === templateName).length === 1, 'No duplicate marketplace record was created');

  const mineFilter = await request('GET', '/document-templates?view=marketplace&authorType=advocate', { token: a.token });
  check(Array.isArray(mineFilter.data) && mineFilter.data.some((t) => t.id === templateId), 'Marketplace “My templates” filter includes it');
  const adminFilterOwn = await request('GET', '/document-templates?view=marketplace&authorType=admin', { token: a.token });
  check(Array.isArray(adminFilterOwn.data) && !adminFilterOwn.data.some((t) => t.id === templateId), 'Marketplace “Admin templates” filter excludes personal templates');

  // 4. Open from marketplace.
  const detail = await request('GET', `/document-templates/${templateId}`, { token: a.token });
  check(detail.status === 200 && detail.data.isOwner === true, '4a. A can open the marketplace entry');
  const preview = await request('GET', `/document-templates/${templateId}/preview`, { token: a.token });
  check(preview.status === 200 && typeof preview.data.html === 'string', '4b. Original document preview renders');

  const generated = await request('POST', '/documents/generate', {
    token: a.token,
    body: { templateId, name: `${templateName} — working copy` },
  });
  const docId = generated.data?.id;
  if (docId) createdDocumentIds.push(docId);
  check(generated.status < 300 && Boolean(docId), '4c. Opening creates an independent working copy');
  check(generated.data?.originalTemplateId === templateId, 'Working copy references the original template');

  // 5. Save an edited working copy (same DOCX bytes; version must advance).
  const saveFd = new FormData();
  saveFd.append('file', new Blob([fs.readFileSync(fixture)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), 'edited.docx');
  saveFd.append('notes', 'Integration test edit');
  const saved = await request('PATCH', `/documents/${docId}/docx`, { token: a.token, form: saveFd });
  check(saved.status < 300 && Number(saved.data?.currentVersion) >= 2, '5. A saves an edited working copy', `v${saved.data?.currentVersion}`);

  // 6. Reopen the saved copy.
  const reopened = await request('GET', `/documents/${docId}`, { token: a.token });
  const reopenedFile = await request('GET', `/documents/${docId}/file`, { token: a.token, raw: true });
  check(reopened.status === 200 && reopenedFile.status === 200, '6. A reopens the saved working copy and its file');

  // 7. Original master unchanged.
  const originalRowAfter = await prisma.documentTemplate.findUnique({ where: { id: templateId } });
  check(
    originalRowAfter.storageKey === originalRowBefore.storageKey && fileHash(originalRowAfter.storageKey) === originalHashBefore,
    '7. The original uploaded template file is unchanged',
  );

  // The owner may fetch their own master file for backup/replacement, and this
  // is never treated as a paid Admin-template purchase.
  const ownerMaster = await request('GET', `/document-templates/${templateId}/download`, { token: a.token, raw: true });
  check(ownerMaster.status === 200 && ownerMaster.buffer.length > 0, '7b. Owner can fetch their own master file without an Admin template purchase');
  check(hash(ownerMaster.buffer) === originalHashBefore, '7c. Owner download returns the unchanged original');

  // 8. Advocate B privacy.
  const bMarket = await request('GET', '/document-templates?view=marketplace', { token: b.token });
  check(Array.isArray(bMarket.data) && !bMarket.data.some((t) => t.id === templateId), '8a. B’s marketplace does not list A’s template');
  const bSearch = await request('GET', `/document-templates?view=marketplace&search=${encodeURIComponent(templateName)}`, { token: b.token });
  check(!(bSearch.data || []).some((t) => t.id === templateId), '8b. B cannot find A’s template by search');
  const bDetail = await request('GET', `/document-templates/${templateId}`, { token: b.token });
  check(bDetail.status === 404, '8c. B cannot open A’s template by id', `HTTP ${bDetail.status}`);
  const bPreview = await request('GET', `/document-templates/${templateId}/preview`, { token: b.token });
  check(bPreview.status === 404, '8d. B cannot preview A’s template', `HTTP ${bPreview.status}`);
  const bDownload = await request('GET', `/document-templates/${templateId}/download`, { token: b.token });
  check(bDownload.status === 403 || bDownload.status === 404, '8e. B cannot download the original file', `HTTP ${bDownload.status}`);
  const bGenerate = await request('POST', '/documents/generate', { token: b.token, body: { templateId } });
  check(bGenerate.status === 404, '8f. B cannot create a working copy from A’s template', `HTTP ${bGenerate.status}`);
  const bDoc = await request('GET', `/documents/${docId}`, { token: b.token });
  check(bDoc.status === 404, '8g. B cannot open A’s working copy', `HTTP ${bDoc.status}`);
  const bOwnFilter = await request('GET', '/document-templates?view=marketplace&authorType=advocate', { token: b.token });
  check(!(bOwnFilter.data || []).some((t) => t.id === templateId), '8h. B’s “My templates” filter never shows A’s upload');

  // 8i-8l. Backend authorization is enforced, not just client-side routing.
  const anonAdmin = await request('GET', '/admin/admins');
  check(anonAdmin.status === 401, '8i. Admin API rejects unauthenticated requests', `HTTP ${anonAdmin.status}`);
  const advocateAdmin = await request('GET', '/admin/admins', { token: a.token });
  check(advocateAdmin.status === 403, '8j. Advocate token is rejected by the Admin API', `HTTP ${advocateAdmin.status}`);
  const advocateTemplateAdmin = await request('GET', '/admin/document-templates', { token: a.token });
  check(advocateTemplateAdmin.status === 403, '8k. Advocate token cannot list admin templates', `HTTP ${advocateTemplateAdmin.status}`);
  const escalation = await request('PUT', '/users/profile', {
    token: a.token,
    body: { role: 'SUPER_ADMIN', isAdmin: true, name: 'Owner a' },
  });
  const profileAfter = await request('GET', '/users/profile', { token: a.token });
  check(
    escalation.status < 300 && profileAfter.data?.role === 'ADVOCATE',
    '8l. Profile update cannot escalate the account role',
    `role=${profileAfter.data?.role}`,
  );

  // 9. Replace keeps one record.
  const beforeVersion = originalRowAfter.version;
  const replaceFd = new FormData();
  replaceFd.append('file', new Blob([fs.readFileSync(fixture)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }), 'replacement.docx');
  replaceFd.append('notes', 'Integration test replacement');
  const replaced = await request('POST', `/document-templates/${templateId}/replace`, { token: a.token, form: replaceFd });
  check(replaced.status < 300 && replaced.data?.version === beforeVersion + 1, '9a. Replace creates a new version', `v${replaced.data?.version}`);
  const afterReplace = await request('GET', `/document-templates?view=marketplace&search=${encodeURIComponent(templateName)}`, { token: a.token });
  check((afterReplace.data || []).filter((t) => t.id === templateId).length === 1, '9b. Replace does not duplicate the marketplace entry');
  const replacedRow = await prisma.documentTemplate.findUnique({ where: { id: templateId } });
  createdStorageKeys.add(replacedRow.storageKey);

  // 10. Archive / restore / delete visibility.
  const archived = await request('PUT', `/document-templates/${templateId}`, { token: a.token, body: { isActive: false } });
  check(archived.status < 300, '10a. Owner can archive a personal template');
  const afterArchive = await request('GET', '/document-templates?view=marketplace', { token: a.token });
  check(!(afterArchive.data || []).some((t) => t.id === templateId), '10b. Archived template is hidden from the marketplace');
  const restored = await request('PUT', `/document-templates/${templateId}`, { token: a.token, body: { isActive: true } });
  check(restored.status < 300, '10c. Owner can restore an archived template');
  const afterRestore = await request('GET', '/document-templates?view=marketplace', { token: a.token });
  check((afterRestore.data || []).some((t) => t.id === templateId), '10d. Restored template reappears');

  const deleted = await request('DELETE', `/document-templates/${templateId}`, { token: a.token });
  check(deleted.status < 300, '10e. Owner can delete a personal template');
  const afterDelete = await request('GET', '/document-templates?view=marketplace', { token: a.token });
  check(!(afterDelete.data || []).some((t) => t.id === templateId), '10f. Deleted template is hidden from the marketplace');
  const afterDeleteMine = await request('GET', '/document-templates?scope=private', { token: a.token });
  check(!(afterDeleteMine.data || []).some((t) => t.id === templateId), '10g. Deleted template is hidden from My Templates');

  // 11. Admin templates still visible.
  const adminTemplate = await prisma.documentTemplate.findFirst({
    where: { deletedAt: null, scope: 'GLOBAL', advocateId: null, isActive: true, assignedToAll: true },
    orderBy: { createdAt: 'asc' },
  });
  if (adminTemplate) {
    const bAll = await request('GET', '/document-templates?view=marketplace&authorType=admin', { token: b.token });
    check((bAll.data || []).some((t) => t.id === adminTemplate.id), '11. Admin templates remain visible in the marketplace', adminTemplate.name);
    const bAdminDetail = await request('GET', `/document-templates/${adminTemplate.id}`, { token: b.token });
    check(bAdminDetail.status === 200 && bAdminDetail.data.ownership === 'ADMIN', 'Admin template detail still works and is labelled Admin Template');
  } else {
    console.log('  SKIP 11. No published admin template exists in this database.');
  }

  // 12. Payment lock on A's own working copy (existing custom-template rule).
  const locked = await request('GET', `/documents/${docId}/download?format=docx`, { token: a.token });
  check(locked.status === 402 && locked.data?.paymentRequired === true, '12. Download stays locked until the configured fee is paid', `HTTP ${locked.status}`);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${passed}/${results.length} checks passed${failed.length ? `, ${failed.length} failed` : ''}.\n`);
  if (failed.length) {
    for (const item of failed) console.log(`  - FAILED: ${item.name}${item.detail ? ` (${item.detail})` : ''}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error('\nFATAL:', error?.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (createdDocumentIds.length) {
        const docs = await prisma.document.findMany({ where: { id: { in: createdDocumentIds } } });
        for (const doc of docs) createdStorageKeys.add(doc.storageKey);
        const versions = await prisma.documentVersion.findMany({ where: { documentId: { in: createdDocumentIds } } });
        for (const version of versions) createdStorageKeys.add(version.storageKey);
        await prisma.document.deleteMany({ where: { id: { in: createdDocumentIds } } });
      }
      if (createdTemplateIds.length) {
        const versions = await prisma.templateVersion.findMany({ where: { templateId: { in: createdTemplateIds } } });
        for (const version of versions) createdStorageKeys.add(version.storageKey);
        await prisma.documentTemplate.deleteMany({ where: { id: { in: createdTemplateIds } } });
      }
      if (createdUserIds.length) {
        // Audit rows reference the user without a cascade, so clear them first.
        await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      for (const key of createdStorageKeys) {
        try {
          fs.unlinkSync(path.join(uploadsDir, key));
        } catch {
          // File may be shared with an untouched template; leave it in place.
        }
      }
    } catch (error) {
      console.error('Cleanup warning:', error?.message || error);
    }
    await prisma.$disconnect();
  });
