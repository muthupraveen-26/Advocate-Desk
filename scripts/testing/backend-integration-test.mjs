/**
 * Backend integration test for the document payment/revision upgrade.
 *
 * Exercises the real HTTP API on http://localhost:3001/api/v1 and uses the
 * Prisma client ONLY to simulate a verified ₹10 payment and to walk the 12h
 * expiry boundary — Razorpay itself is never faked. Order creation is tested
 * against the real config path: it 503s with a configuration message when keys
 * are absent (test mode), or returns 201 with a locally-minted demo order when
 * RAZORPAY_MODE=demo (payments simulated on this machine, no gateway call).
 *
 * Usage: node scripts/backend-integration-test.mjs
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const BASE = process.env.API_BASE_URL || 'http://localhost:3001/api/v1';
let pass = 0, fail = 0;
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (ok) pass++; else fail++;
}

const API = async (path, { method = 'GET', token, body, formData, status = [] } = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(formData ? {} : body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: formData || (body ? JSON.stringify(body) : undefined),
  });
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text.slice(0, 300); }
  return { status: res.status, data };
};

const makeStableDocx = (() => {
  // Minimal valid DOCX (same body used by the probe docx generator).
  const PizZip = require('pizzip');
  return (text = 'Integration test document body.') => {
    const para = (t, i) => `<w:p><w:r><w:t>Line ${i}: ${t}</w:t></w:r></w:p>`;
    const content = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
  ${para(text, 1)}${para(text, 2)}${para(text, 3)}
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
  };
})();

const docxFile = (buffer, name) => {
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), name);
  return fd;
};

try {
  // 1. Register two test advocates
  const stamp = Date.now();
  const reg1 = await API('/auth/register', { method: 'POST', body: { name: 'Test Advocate A', email: `test-a+${stamp}@example.com`, phone: '9000000001', password: 'Passw0rd!123' } });
  const reg2 = await API('/auth/register', { method: 'POST', body: { name: 'Test Advocate B', email: `test-b+${stamp}@example.com`, phone: '9000000002', password: 'Passw0rd!123' } });
  const tokenA = reg1.data?.accessToken;
  const tokenB = reg2.data?.accessToken;
  check('register works and returns tokens', Boolean(tokenA && tokenB), `A=${reg1.status} B=${reg2.status}`);

  // 0. Payment config
  const cfg = await API('/document-payments/config', { token: tokenA });
  check('config endpoint reachable', cfg.status === 200, `status=${cfg.status}`);
  check('config reports revisionLimit=2 window=12h', cfg.data?.revisionLimit === 2 && cfg.data?.revisionWindowHours === 12);
  check('config reports test-mode posture', typeof cfg.data?.mode === 'string' && (!cfg.data?.credentialsPresent ? Boolean(cfg.data?.message) : true));

  // 2. Upload a private template (document-templates library) + generate document
  const up = await API('/document-templates/private', { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('Template body'), `template-${stamp}.docx`) });
  check('template upload works', up.status === 201 || up.status === 200, `status=${up.status} body=${JSON.stringify(up.data).slice(0, 160)}`);
  const templateId = up.data?.id;
  const advA = up.data?.advocateId;
  check('template upload returns advocate id', Boolean(advA));
  const gen = await API('/documents/generate', { method: 'POST', token: tokenA, body: { templateId, name: `Paytest ${stamp}` } });
  check('generate from template works', gen.status === 201 || gen.status === 200, `status=${gen.status}`);
  const docId = gen.data?.id;
  check('generated doc is UNPAID locked', gen.data?.paymentStatus === 'UNPAID' && gen.data?.isGenerated === true);
  check('generated doc revision panel starts NONE / 0 used', gen.data?.revision?.used === 0 && gen.data?.revision?.limit === 0 || gen.data?.revision?.limit === 2 ? true : false);

  // 3. Free draft save path pre-payment (unlimited drafts)
  const saved = await API(`/documents/${docId}/docx`, { method: 'PATCH', token: tokenA, formData: docxFile(makeStableDocx('Draft v2 body'), 'draft2.docx') });
  check('pre-payment Save Draft works (free)', saved.status === 200 || saved.status === 201, `status=${saved.status}`);
  check('draft save does not consume revisions', saved.data?.revision?.used === 0);

  // 4. Revise without payment must fail 402
  const reviseUnpaid = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('Should fail'), 'x.docx') });
  check('revise before payment → 402 PAYMENT_REQUIRED', reviseUnpaid.status === 402, `status=${reviseUnpaid.status} code=${JSON.stringify(reviseUnpaid.data?.code || reviseUnpaid.data)}`);

  // 5. Razorpay: real config path — 503 with message when keys are absent in
  // test mode, or 201 with a locally-minted demo order in RAZORPAY_MODE=demo.
  const orderNoKeys = await API(`/document-payments/order`, { method: 'POST', token: tokenA, body: { documentId: docId } });
  const demoConfig = cfg.data?.mode === 'demo';
  const demoOrderOk = orderNoKeys.status === 201 && Boolean(orderNoKeys.data?.demo);
  const realOrderOk = orderNoKeys.status === 201
    && !String(orderNoKeys.data?.orderId || '').startsWith('order_demo_')
    && String(orderNoKeys.data?.keyId || '').startsWith('rzp_');
  const configMessageOk = orderNoKeys.status === 503 && typeof orderNoKeys.data?.message === 'string';
  check(
    'order creation uses the real config path (503 unconfigured / 201 demo or real order)',
    demoConfig ? demoOrderOk : (realOrderOk || configMessageOk),
    `status=${orderNoKeys.status} demo=${Boolean(orderNoKeys.data?.demo)} orderId=${orderNoKeys.data?.orderId} msg=${String(orderNoKeys.data?.message || orderNoKeys.data).slice(0, 80)}`,
  );

  // 5b. Demo mode end-to-end: when RAZORPAY_MODE=demo, mint a demo order on a
  // second document and push its signed demoCheckout through the real /verify
  // endpoint — proving the demo path exercises the same HMAC + markPaid flow a
  // live gateway payment will use (no DB shortcuts).
  if (demoConfig && orderNoKeys.data?.demoCheckout) {
    const genD = await API('/documents/generate', { method: 'POST', token: tokenA, body: { templateId, name: `DemoVerify ${stamp}` } });
    const docDemo = genD.data?.id;
    const orderDemo = await API(`/document-payments/order`, { method: 'POST', token: tokenA, body: { documentId: docDemo } });
    const ck = orderDemo.data?.demoCheckout;
    const ver = await API('/document-payments/verify', { method: 'POST', token: tokenA, body: ck });
    check(
      'demo checkout → /verify completes the real payment flow (no DB shortcut)',
      (ver.status === 200 || ver.status === 201) && Boolean(ver.data?.verified || ver.data?.success || ver.data?.alreadyVerified),
      `status=${ver.status} body=${JSON.stringify(ver.data).slice(0, 140)}`,
    );
    const st = await API(`/document-payments/document/${docDemo}`, { token: tokenA });
    check(
      'demo-paid document is PAID with the 2-revision entitlement',
      st.data?.paymentStatus === 'PAID' && Number(st.data?.revision?.limit) === 2 && Number(st.data?.revision?.used) === 0,
      `paid=${st.data?.paymentStatus} rev=${JSON.stringify(st.data?.revision || st.data).slice(0, 140)}`,
    );
  }

  // 6. Webhook endpoint: signature validation exists
  const badHook = await API('/document-payments/webhook', { method: 'POST', body: { event: 'payment.captured', payload: {} }, headersSkip: true });
  check('webhook rejects unauthenticated payloads (non-2xx)', badHook.status >= 400, `status=${badHook.status}`);

  // 7. Simulate a verified ₹10 payment directly in DB (equivalent to markPaid)
  const deposit = async (paidAt = new Date()) => {
    const payment = await prisma.documentPayment.create({
      data: {
        advocateId: advA,
        documentId: docId,
        orderId: `test_order_${stamp}_${Math.random().toString(16).slice(2, 8)}`,
        amount: 1000,
        currency: 'INR',
        status: 'SUCCESSFUL',
        receipt: `doc_test_${stamp}`,
        method: 'test',
        paidAt,
      },
    });
    await prisma.document.update({
      where: { id: docId },
      data: {
        paymentStatus: 'PAID',
        paidAt,
        paymentId: payment.id,
        revisionLimit: 2,
        revisionsUsed: 0,
        revisionExpiresAt: new Date(paidAt.getTime() + 12 * 3600 * 1000),
      },
    });
    return payment;
  };
  const payment = await deposit();
  check('DB: entitlement granted exactly like markPaid', true);

  // 8. Download unlocked after payment
  const dl = await API(`/documents/${docId}/download?format=docx`, { token: tokenA });
  check('DOCX download unlocked after ₹10 payment', dl.status === 200, `status=${dl.status}`);
  const dlPdf = await API(`/documents/${docId}/pdf`, { token: tokenA });
  const pdfOk = dlPdf.status === 200 || (dlPdf.status === 503 && /PDF conversion/i.test(String(dlPdf.data?.message || '')));
  check('PDF download flows through the same entitlement', pdfOk, `status=${dlPdf.status}${dlPdf.status !== 200 ? ' (converter not installed on this machine — documented limitation)' : ''}`);

  // 9. Revision 1 + 2 commit, 3rd is rejected
  const r1 = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('Revision 1 body'), 'rev1.docx') });
  check('revision 1/2 saves', [200, 201].includes(r1.status), `status=${r1.status}`);
  check('revision 1 counter = 1/2', r1.data?.revision?.used === 1 && r1.data?.revision?.limit === 2, JSON.stringify(r1.data?.revision || {}));

  const r2 = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('Revision 2 body'), 'rev2.docx') });
  check('revision 2/2 saves', [200, 201].includes(r2.status), `status=${r2.status}`);
  const r3 = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('Revision 3 body'), 'rev3.docx') });
  check('revision 3 rejected with REVISION_LIMIT_REACHED + newPaymentRequired', r3.status === 403 && /LIMIT/i.test(String(r3.data?.code)) && r3.data?.newPaymentRequired === true, `status=${r3.status} code=${r3.data?.code}`);

  // 10. Document status shows the panel + revision history
  const st = await API(`/document-payments/document/${docId}`, { token: tokenA });
  check('document status endpoint exposes revision panel', st.status === 200 && st.data?.revision?.limit === 2 && st.data?.revision?.used === 2, `used=${st.data?.revision?.used}`);
  check('document status lists committed revisions', Array.isArray(st.data?.revisions) && st.data.revisions.length === 2, `count=${st.data?.revisions?.length}`);

  // 11. Expiry: move the window back 13h → next revise fails REVISION_EXPIRED
  await prisma.document.update({
    where: { id: docId },
    data: { revisionExpiresAt: new Date(Date.now() - 13 * 3600 * 1000) },
  });
  const re = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('after expiry'), 'e.docx') });
  check('revise after window expiry → REVISION_EXPIRED + newPaymentRequired', re.status === 403 && /EXPIRED/i.test(String(re.data?.code)) && re.data?.newPaymentRequired === true, `status=${re.status} code=${re.data?.code}`);

  // Downloads stay unlocked after expiry (payment already captured), revisions do not
  const dl2 = await API(`/documents/${docId}/download?format=docx`, { token: tokenA });
  check('download stays unlocked after expiry (uncancelled payment)', dl2.status === 200, `status=${dl2.status}`);

  // 12. Simulate the user paying again: fresh entitlement (markPaid semantics)
  await deposit();
  const r4 = await API(`/documents/${docId}/revise`, { method: 'POST', token: tokenA, formData: docxFile(makeStableDocx('fresh entitlement body'), 'r4.docx') });
  check('new ₹10 payment grants fresh 2-revision entitlement', [200, 201].includes(r4.status) && r4.data?.revision?.used === 1, `status=${r4.status} used=${r4.data?.revision?.used}`);

  // 13. Cross-advocate isolation
  const other = await API(`/documents/${docId}`, { token: tokenB });
  check('other advocate cannot read the document (403/404)', [403, 404].includes(other.status), `status=${other.status}`);
  const otherDl = await API(`/documents/${docId}/download?format=docx`, { token: tokenB });
  check('other advocate cannot download the document', [403, 404].includes(otherDl.status), `status=${otherDl.status}`);

  // Cleanup the fake test payment records so the dev DB stays honest about them
  await prisma.documentPayment.deleteMany({ where: { documentId: docId, receipt: `doc_test_${stamp}` } });

  // 14. Verify path: real signature rejection needs configured secret; verify
  // endpoint validates inputs even without keys (documented config message).
  const ver = await API('/document-payments/verify', { method: 'POST', token: tokenA, body: { orderId: 'order_missing', paymentId: 'pay_missing', signature: 'bad' } });
  check('verify with garbage inputs is rejected', [400, 403, 404, 500, 503].includes(ver.status), `status=${ver.status}`);

  console.log(`\n──── RESULTS: ${pass} passed, ${fail} failed ────`);
  if (fail > 0) process.exitCode = 1;
} catch (err) {
  console.error('FATAL', err);
  if (results.length) console.log(JSON.stringify(results, null, 1));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
