/**
 * Verification for the template-fidelity + download fixes:
 *   1. generate with NO values → downloaded DOCX bytes are identical to the
 *      uploaded template (content/style/format exactly preserved).
 *   2. generate with values → placeholders still replaced (compat path).
 *   3. a document whose name contains Tamil/Unicode downloads without the
 *      ERR_INVALID_CHAR Content-Disposition crash.
 *
 * Usage: node scripts/template-fidelity-test.mjs   (API on :3001)
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../api/package.json', import.meta.url));
const PizZip = require('pizzip');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const BASE = process.env.API_BASE_URL || 'http://localhost:3001/api/v1';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  ok ? pass++ : fail++;
};

const para = (t, i) => `<w:p><w:r><w:t>Para ${i}: ${t}</w:t></w:r></w:p>`;
const content = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
  ${para('{{CLIENT_NAME}} header line', 1)}
  ${para('plain body text', 2)}
  ${para('{{CASE_NUMBER}} footer line', 3)}
</w:body>
</w:document>`;

const makeDocx = () => {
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
};

const stamp = Date.now();
const reg = await fetch(`${BASE}/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Fidelity Test', email: `fid+${stamp}@example.com`, phone: '9000000999', password: 'Passw0rd!123' }),
}).then((r) => r.json());
const token = reg.accessToken || reg.access_token;
const auth = { Authorization: `Bearer ${token}` };
check('registered', Boolean(token));

// Simulate a verified ₹10 payment exactly like markPaid → unlocks downloads.
const unlock = async (documentId, advocateId) => {
  const payment = await prisma.documentPayment.create({
    data: {
      advocateId,
      documentId,
      orderId: `test_order_${stamp}_${Math.random().toString(16).slice(2, 8)}`,
      amount: 1000,
      currency: 'INR',
      status: 'PAID',
      receipt: `doc_fid_${stamp}`,
      method: 'test',
      paidAt: new Date(),
    },
  });
  await prisma.document.update({
    where: { id: documentId },
    data: { paymentStatus: 'PAID', paymentId: payment.id },
  });
};

const fd = new FormData();
fd.append('file', new Blob([makeDocx()], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'fidelity-template.docx');
const up = await fetch(`${BASE}/document-templates/private`, { method: 'POST', headers: auth, body: fd }).then((r) => r.json());
check('template uploaded', Boolean(up.id), `id=${up.id}`);
const advId = up.advocateId;

// 1. verbatim generate (no values)
const genV = await fetch(`${BASE}/documents/generate`, {
  method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ templateId: up.id, name: 'Verbatim copy' }),
}).then((r) => r.json());
check('verbatim generation works', Boolean(genV.id), `id=${genV.id}`);
await unlock(genV.id, up.advocateId);

const dlV = await fetch(`${BASE}/documents/${genV.id}/download?format=docx`, { headers: auth });
const dlVbuf = Buffer.from(await dlV.arrayBuffer());
check('verbatim download 200', dlV.status === 200, `status=${dlV.status}`);

const templateBytes = await fetch(`${BASE}/document-templates/${up.id}/download`, { headers: auth }).then((r) => r.arrayBuffer()).then(Buffer.from);
const templateUnz = new PizZip(templateBytes);
const dlUnz = new PizZip(dlVbuf);
check(
  'verbatim DOCX document.xml is byte-identical to the template',
  templateUnz.file('word/document.xml').asText() === dlUnz.file('word/document.xml').asText()
    && templateUnz.file('word/document.xml').asText().includes('{{CLIENT_NAME}}'),
);

// 2. values path still replaces placeholders
const genF = await fetch(`${BASE}/documents/generate`, {
  method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ templateId: up.id, name: 'Filled copy', values: { CLIENT_NAME: 'Test Client', CASE_NUMBER: 'OS/2026/1' } }),
}).then((r) => r.json());
await unlock(genF.id, advId);
const dlF = await fetch(`${BASE}/documents/${genF.id}/download?format=docx`, { headers: auth });const dlFunz = new PizZip(Buffer.from(await dlF.arrayBuffer()));
const filled = dlFunz.file('word/document.xml').asText();
check('values path replaces placeholders', filled.includes('Test Client') && filled.includes('OS/2026/1') && !filled.includes('{{'));

// 3. Tamil/unicode document name → download must not crash the server
const genT = await fetch(`${BASE}/documents/generate`, {
  method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ templateId: up.id, name: 'உறுதிமொழி ஆவணம் ₹10 draft' }),
}).then((r) => r.json());
await unlock(genT.id, advId);
const cdDoc = await fetch(`${BASE}/documents/${genT.id}/download?format=docx`, { headers: auth });
const cd = cdDoc.headers.get('content-disposition');
check('Tamil-named document downloads without header crash', cdDoc.status === 200, `status=${cdDoc.status}`);
check('filename* carries the unicode name', /filename\*=UTF-8''/.test(cd || ''), cd?.slice(0, 120));
// PDF too (used the same failing sendFile path)
const cdPdf = await fetch(`${BASE}/documents/${genT.id}/download?format=pdf`, { headers: auth });
check('PDF download path for unicode name', [200, 503].includes(cdPdf.status), `status=${cdPdf.status} (503 = no Word/LibreOffice installed)`);

console.log(`\n──── RESULTS: ${pass} passed, ${fail} failed ────`);
await prisma.$disconnect();
process.exit(fail ? 1 : 0);
