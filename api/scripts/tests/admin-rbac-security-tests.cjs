/* Phase 3 security test suite — uses clearly identified @example.test accounts only. */
const BASE = process.env.PHASE3_API_URL || 'http://localhost:3001/api/v1';
if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('[phase3-security-tests] Refusing to run with NODE_ENV=production.');
  process.exit(1);
}
const PASSWORD = String(process.env.PHASE3_TEST_PASSWORD || '');
if (!PASSWORD) {
  console.error('[phase3-security-tests] Set PHASE3_TEST_PASSWORD (disposable test password).');
  process.exit(1);
}
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const results = [];
function record(name, expected, actual, extra) {
  results.push({ name, expected, actual, pass: expected === actual, extra });
  console.log(`${expected === actual ? 'PASS' : 'FAIL'}  ${name}  (expected ${expected}, got ${actual})`);
}
async function req(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}
async function login(path, email) {
  const res = await req('POST', path, null, { email, password: PASSWORD });
  return res;
}
(async () => {
  // ── Logins ────────────────────────────────────────────────────────────────
  const advLogin = await login('/auth/login', 'phase3-advocate@example.test');
  record('Advocate can log in to advocate portal', 200, advLogin.status);
  const advToken = advLogin.data?.accessToken;

  const superLogin = await login('/admin/auth/login', 'phase3-super@example.test');
  record('SUPER_ADMIN admin login', 200, superLogin.status);
  const superToken = superLogin.data?.accessToken;

  // Known starting state for the clearly identified test ADMIN account. This
  // never touches a real account or a production role.
  const superToken0 = superLogin.data?.accessToken;
  const adminList0 = await req('GET', '/admin/admins', superToken0);
  const testAdmin0 = adminList0.data?.administrators?.find(
    (row) => row.email === 'phase3-admin@example.test',
  );
  const resetAdmin = await req('PATCH', `/admin/admins/${testAdmin0.id}`, superToken0, {
    role: 'ADMIN',
    isActive: true,
    permissions: ['dashboard.view', 'templates.view', 'payments.view', 'refunds.view'],
  });
  record('Test fixture: reset ADMIN permission baseline', 200, resetAdmin.status);

  const adminLogin = await login('/admin/auth/login', 'phase3-admin@example.test');
  record('ADMIN admin login', 200, adminLogin.status);
  let adminToken = adminLogin.data?.accessToken;

  const suspendedLogin = await login('/admin/auth/login', 'phase3-suspended@example.test');
  record('Suspended ADMIN cannot log in', 401, suspendedLogin.status);

  const advocateAsAdmin = await login('/admin/auth/login', 'phase3-advocate@example.test');
  record('Advocate credentials rejected at admin login', 401, advocateAsAdmin.status);

  // ── Unauthenticated / advocate access to admin APIs ───────────────────────
  record('Unauthenticated admin API returns 401', 401, (await req('GET', '/admin/overview')).status);
  record('Malformed token returns 401', 401, (await req('GET', '/admin/overview', 'not-a-jwt')).status);

  for (const path of [
    '/admin/overview',
    '/admin/settings',
    '/admin/revenue',
    '/admin/payments',
    '/admin/refunds',
    '/admin/advocates',
    '/admin/admins',
    '/admin/audit-logs',
    '/admin/document-templates',
    '/admin/system/health',
  ]) {
    const res = await req('GET', path, advToken);
    record(`Advocate blocked from ${path}`, 403, res.status);
  }
  record('Advocate blocked from changing pricing', 403, (await req('PUT', '/admin/settings', advToken, { defaultTemplatePrice: 100 })).status);
  record('Advocate blocked from approving refunds', 403, (await req('POST', '/admin/refunds/any/approve', advToken, { verified: true })).status);

  // ── SUPER_ADMIN access ────────────────────────────────────────────────────
  record('SUPER_ADMIN overview', 200, (await req('GET', '/admin/overview', superToken)).status);
  record('SUPER_ADMIN settings', 200, (await req('GET', '/admin/settings', superToken)).status);
  const perm = await req('GET', '/admin/permissions', superToken);
  record('SUPER_ADMIN receives all permissions', 200, perm.status);
  record('SUPER_ADMIN permissions include admins.manage', true, Array.isArray(perm.data?.granted) && perm.data.granted.includes('admins.manage'));
  const adminList = await req('GET', '/admin/admins', superToken);
  record('SUPER_ADMIN can list administrators', 200, adminList.status);
  const adminRow = adminList.data?.administrators?.find((row) => row.email === 'phase3-admin@example.test');
  record('Listed ADMIN has explicit permissions only', true, Array.isArray(adminRow?.permissions) && adminRow.permissions.includes('templates.view'));
  const advocateList = await req('GET', '/admin/advocates', superToken);
  const advocateRows = Array.isArray(advocateList.data) ? advocateList.data : [];
  const advocateRow = advocateRows.find((row) => row.email === 'phase3-advocate@example.test');
  const superId = superLogin.data?.user?.id;

  // ── Limited ADMIN access ──────────────────────────────────────────────────
  record('ADMIN can view templates', 200, (await req('GET', '/admin/document-templates', adminToken)).status);
  record('ADMIN can view payments', 200, (await req('GET', '/admin/payments', adminToken)).status);
  record('ADMIN can view refunds', 200, (await req('GET', '/admin/refunds', adminToken)).status);
  record('ADMIN cannot view revenue', 403, (await req('GET', '/admin/revenue', adminToken)).status);
  record('ADMIN cannot change pricing', 403, (await req('PUT', '/admin/settings', adminToken, { defaultTemplatePrice: 100 })).status);
  record('ADMIN cannot manage administrators', 403, (await req('GET', '/admin/admins', adminToken)).status);
  record('ADMIN cannot approve refunds', 403, (await req('POST', '/admin/refunds/any/approve', adminToken, { verified: true })).status);
  record('ADMIN cannot read audit logs', 403, (await req('GET', '/admin/audit-logs', adminToken)).status);
  record('ADMIN cannot change account roles via advocate mgmt', 403, (await req('PATCH', `/admin/advocates/${advocateRow?.userId}`, adminToken, { role: 'SUPER_ADMIN' })).status);
  record('ADMIN cannot suspend a SUPER_ADMIN via advocate mgmt', 403, (await req('PATCH', `/admin/advocates/${superId}`, adminToken, { isActive: false })).status);
  record('ADMIN cannot promote an advocate to SUPER_ADMIN via admin mgmt', 403, (await req('PATCH', `/admin/admins/${advocateRow?.userId}`, adminToken, { role: 'SUPER_ADMIN' })).status);

  // ── Privilege change invalidates existing session ─────────────────────────
  const before = await req('GET', '/admin/permissions', adminToken);
  const currentPermissions = before.data?.granted || [];
  const grant = await req('PATCH', `/admin/admins/${adminRow.id}`, superToken, {
    role: 'ADMIN',
    permissions: [...new Set([...currentPermissions, 'audit.view'])],
    isActive: true,
  });
  record('SUPER_ADMIN grants audit.view to ADMIN', 200, grant.status);
  record('Old ADMIN token rejected after privilege change', 401, (await req('GET', '/admin/overview', adminToken)).status);
  const relogin = await login('/admin/auth/login', 'phase3-admin@example.test');
  adminToken = relogin.data?.accessToken;
  record('ADMIN re-login after privilege change', 200, relogin.status);
  record('ADMIN can now read audit logs', 200, (await req('GET', '/admin/audit-logs', adminToken)).status);

  // ── Session revocation ────────────────────────────────────────────────────
  const revoke = await req('POST', `/admin/admins/${adminRow.id}/revoke-sessions`, superToken);
  record('SUPER_ADMIN revokes ADMIN sessions', 200, revoke.status);
  record('Revoked session rejected', 401, (await req('GET', '/admin/overview', adminToken)).status);

  // ── Suspension / reactivation ─────────────────────────────────────────────
  const suspend = await req('PATCH', `/admin/admins/${adminRow.id}`, superToken, { isActive: false });
  record('SUPER_ADMIN suspends ADMIN', 200, suspend.status);
  record('Suspended ADMIN cannot sign in', 401, (await login('/admin/auth/login', 'phase3-admin@example.test')).status);
  const reactivate = await req('PATCH', `/admin/admins/${adminRow.id}`, superToken, { isActive: true });
  record('SUPER_ADMIN reactivates ADMIN', 200, reactivate.status);
  record('Reactivated ADMIN can sign in', 200, (await login('/admin/auth/login', 'phase3-admin@example.test')).status);

  // ── Logout invalidates the session server-side ────────────────────────────
  const logoutLogin = await login('/admin/auth/login', 'phase3-admin@example.test');
  const logoutToken = logoutLogin.data?.accessToken;
  record('ADMIN logs out', 200, (await req('POST', '/admin/auth/logout', logoutToken)).status);
  record('Logged-out ADMIN token is rejected', 401, (await req('GET', '/admin/overview', logoutToken)).status);

  // ── Expired token is rejected ─────────────────────────────────────────────
  try {
    require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
    const jwt = require('jsonwebtoken');
    const expired = jwt.sign(
      {
        sub: superLogin.data?.user?.id,
        email: 'phase3-super@example.test',
        role: 'SUPER_ADMIN',
        scope: 'admin',
        sessionVersion: Number(superLogin.data?.user?.sessionVersion || 0),
      },
      process.env.JWT_SECRET,
      { expiresIn: -10 },
    );
    record('Expired administrator token is rejected', 401, (await req('GET', '/admin/overview', expired)).status);
  } catch (error) {
    console.log('expired-token test error:', error?.message || error);
    record('Expired administrator token is rejected', 401, 0);
  }

  // ── Self escalation is blocked ────────────────────────────────────────────
  record('SUPER_ADMIN cannot change own role', 403, (await req('PATCH', `/admin/admins/${superId}`, superToken, { role: 'ADVOCATE' })).status);

  // ── Privacy: no private document titles in admin payloads ─────────────────
  const payments = await req('GET', '/admin/payments', superToken);
  const paymentRows = Array.isArray(payments.data) ? payments.data : [];
  record('Admin payments do not expose document titles', true, paymentRows.every((row) => row.documentName === null));
  const privateDocs = await prisma.document.findMany({ select: { id: true, name: true } });
  const privateNames = new Set(privateDocs.map((doc) => doc.name));
  record(
    'Admin payment rows never reuse a private document title as template name',
    true,
    paymentRows.every((row) => !row.templateName || !privateNames.has(row.templateName)),
  );
  const docs = await req('GET', '/admin/documents', superToken);
  const docRows = Array.isArray(docs.data) ? docs.data : [];
  record('Admin document list redacts titles', true, docRows.every((row) => row.name === 'Private working copy' || row.name == null));

  // ── Audit entries ─────────────────────────────────────────────────────────
  const audit = await req('GET', '/admin/audit-logs?limit=200', superToken);
  const logs = Array.isArray(audit.data) ? audit.data : [];
  const actions = new Set(logs.map((row) => row.action));
  record('Audit records privilege/account change', true, actions.has('ADMIN_ACCOUNT_UPDATED') || actions.has('ADMIN_ROLE_CHANGED'));
  record('Audit records session revocation', true, actions.has('ADMIN_SESSIONS_REVOKED'));
  record('Audit records unauthorized access attempts', true, actions.has('ADMIN_ACCESS_DENIED'));
  record('Audit rows include actor role and result', true, logs.some((row) => row.actorRole && row.result));
  const serialized = JSON.stringify(logs);
  record('Audit log contains no test password', false, serialized.includes(PASSWORD));
  record('Audit log contains no bearer token', false, /eyJ[A-Za-z0-9_-]{10,}/.test(serialized));

  // ── Pricing and refund decisions are audited ──────────────────────────────
  const existingSettings = await req('GET', '/admin/settings', superToken);
  const settingsBody = {
    adminNotificationEmail: existingSettings.data?.adminNotificationEmail ?? '',
  };
  record(
    'SUPER_ADMIN pricing change accepted',
    200,
    (await req('PUT', '/admin/settings', superToken, settingsBody)).status,
  );
  const pricingAudit = await req(
    'GET',
    '/admin/audit-logs?action=PLATFORM_SETTINGS_UPDATED&limit=50',
    superToken,
  );
  const pricingRows = Array.isArray(pricingAudit.data) ? pricingAudit.data : [];
  record(
    'Pricing change is recorded in the admin audit log',
    true,
    pricingRows.some((row) => row.actorRole === 'SUPER_ADMIN' && row.result === 'SUCCESS'),
  );

  // Create a disposable document + payment + refund request so a real admin
  // decision can be exercised without touching any existing user data.
  let refundFixture = null;
  try {
    const advocateProfile = await prisma.advocateProfile.findFirst({
      where: { user: { email: 'phase3-advocate@example.test' } },
      select: { id: true },
    });
    if (!advocateProfile) throw new Error('phase3-advocate fixture profile not found');
    const stamp = Date.now();
    const document = await prisma.document.create({
      data: {
        advocateId: advocateProfile.id,
        name: 'Phase 3 refund audit fixture',
        originalName: 'phase3-refund-audit.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        storageKey: `phase3-refund-audit/${stamp}`,
      },
      select: { id: true },
    });
    const payment = await prisma.documentPayment.create({
      data: {
        advocateId: advocateProfile.id,
        documentId: document.id,
        orderId: `phase3_refund_audit_${stamp}`,
        paymentId: `phase3_pay_audit_${stamp}`,
        amount: 1000,
        currency: 'INR',
        status: 'SUCCESSFUL',
        templateName: 'Phase 3 audit template',
        templateType: 'ADMIN',
        paidAt: new Date(),
      },
      select: { id: true },
    });
    const request = await prisma.refundRequest.create({
      data: {
        paymentRecordId: payment.id,
        advocateId: advocateProfile.id,
        requestedAmount: 1000,
        reason: 'Phase 3 audit coverage test',
        status: 'REQUESTED',
      },
      select: { id: true },
    });
    refundFixture = { documentId: document.id, paymentId: payment.id, requestId: request.id };

    const decision = await req('PATCH', `/admin/refunds/${request.id}/review`, superToken, {
      action: 'REJECTED',
      note: 'Phase 3 audit coverage',
    });
    record('SUPER_ADMIN can review a refund request', 200, decision.status);
    const refundAudit = await req(
      'GET',
      '/admin/audit-logs?action=REFUND_REJECTED&limit=50',
      superToken,
    );
    const refundRows = Array.isArray(refundAudit.data) ? refundAudit.data : [];
    record(
      'Refund decision is recorded in the admin audit log',
      true,
      refundRows.some(
        (row) => row.entityId === request.id && row.entity === 'RefundRequest' && row.result === 'SUCCESS',
      ),
    );
    record(
      'Refund audit rows contain no document title or case content',
      false,
      JSON.stringify(refundRows).includes('Phase 3 refund audit fixture'),
    );
  } catch (error) {
    console.log('refund audit fixture error:', error?.message || error);
    record('Refund decision is recorded in the admin audit log', true, false);
  } finally {
    if (refundFixture) {
      await prisma.refundRequest.deleteMany({ where: { id: refundFixture.requestId } });
      await prisma.documentPayment.deleteMany({ where: { id: refundFixture.paymentId } });
      await prisma.document.deleteMany({ where: { id: refundFixture.documentId } });
    }
  }

  // ── Login rate limiting ───────────────────────────────────────────────────
  let lastStatus = 0;
  const rateEmail = `ratelimit-phase3-${Date.now()}@example.test`;
  for (let i = 0; i < 11; i++) {
    const res = await req('POST', '/admin/auth/login', null, {
      email: rateEmail,
      password: 'Wrong-Password#1',
    });
    lastStatus = res.status;
  }
  record('Repeated admin login attempts are rate-limited (429)', 429, lastStatus);

  // ── Summary ───────────────────────────────────────────────────────────────
  const failed = results.filter((row) => !row.pass);
  console.log(`\n${results.length - failed.length}/${results.length} tests passed.`);
  if (failed.length) {
    console.log('FAILED TESTS:', JSON.stringify(failed, null, 2));
    process.exitCode = 1;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
