/**
 * Phase 6 — authentication, password management, OTP disabled state and email
 * verification readiness. Runs against a live API and a disposable database.
 *
 * Usage (from api/):
 *   $env:PHASE6_TEST_PASSWORD='...'; node scripts/tests/auth-email-otp-tests.cjs
 *
 * Every account it creates uses the reserved @example.test domain and is
 * removed at the end. It never changes a real advocate/admin account.
 */
try { require('dotenv').config(); } catch {}
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./prisma/dev.db';

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const BASE = process.env.PHASE6_API_URL || 'http://localhost:3001/api/v1';
const PASSWORD = String(process.env.PHASE6_TEST_PASSWORD || process.env.PHASE5_TEST_PASSWORD || '');
const RUN = `p6-${Date.now()}`;

if (!PASSWORD) {
  console.error('[phase6] Set PHASE6_TEST_PASSWORD to a disposable test password.');
  process.exit(2);
}

let passed = 0;
let failed = 0;
function record(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}${detail ? ` - ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` - ${detail}` : ''}`);
  }
}

async function req(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

async function register(email, name) {
  return req('POST', '/auth/register', null, {
    name,
    email,
    phone: '9000000200',
    password: PASSWORD,
  });
}

async function login(email, password) {
  return req('POST', '/auth/login', null, { email, password });
}

async function cleanupUser(email) {
  const user = await prisma.user.findUnique({ where: { email }, include: { advocateProfile: true } });
  if (!user) return;
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.deleteMany({ where: { userId: user.id } });
    await tx.emailOtp.deleteMany({ where: { email } });
    await tx.notification.deleteMany({ where: { userId: user.id } });
    await tx.userSettings.deleteMany({ where: { userId: user.id } });
    if (user.advocateProfile) {
      await tx.advocateProfile.delete({ where: { id: user.advocateProfile.id } });
    }
    await tx.user.delete({ where: { id: user.id } });
  });
}

const POLICY = 'LongEnough!2026x';

async function main() {
  // ---- OTP disabled state -------------------------------------------------
  const status = await req('GET', '/auth/otp/status');
  record('OTP status endpoint responds', status.status === 200, `HTTP ${status.status}`);
  record('OTP is disabled by default', status.data?.enabled === false && status.data?.mode === 'disabled');
  const otpRequest = await req('POST', '/auth/otp/request', null, { email: 'nobody@example.test' });
  record('OTP request rejected while disabled', otpRequest.status === 503, `HTTP ${otpRequest.status}`);
  const otpVerify = await req('POST', '/auth/otp/verify', null, { email: 'nobody@example.test', code: '123456' });
  record('OTP verify rejected while disabled', otpVerify.status === 503, `HTTP ${otpVerify.status}`);

  // ---- Change password account -------------------------------------------
  const changeEmail = `${RUN}-change@example.test`;
  const changeUser = await register(changeEmail, 'Phase 6 Change Advocate');
  record('Disposable advocate registered', changeUser.status === 201, `HTTP ${changeUser.status}`);
  const firstLogin = await login(changeEmail, PASSWORD);
  record('Existing password login works', firstLogin.status === 200 && Boolean(firstLogin.data?.accessToken));
  const firstToken = firstLogin.data?.accessToken;
  const firstRefresh = firstLogin.data?.refreshToken;

  const badLogin = await login(changeEmail, 'WrongPassword!2026');
  record('Wrong password is rejected', badLogin.status === 401);

  const wrongCurrent = await req('PUT', '/users/change-password', firstToken, {
    currentPassword: 'NotMyPassword!1',
    newPassword: 'AnotherStrong!2026',
    confirmPassword: 'AnotherStrong!2026',
  });
  record('Change password rejects wrong current password', wrongCurrent.status === 401, `HTTP ${wrongCurrent.status}`);

  const weakNew = await req('PUT', '/users/change-password', firstToken, {
    currentPassword: PASSWORD,
    newPassword: 'short',
    confirmPassword: 'short',
  });
  record('Change password enforces strength policy', weakNew.status === 400, `HTTP ${weakNew.status}`);

  const mismatch = await req('PUT', '/users/change-password', firstToken, {
    currentPassword: PASSWORD,
    newPassword: 'AnotherStrong!2026',
    confirmPassword: 'DifferentStrong!2026',
  });
  record('Change password rejects mismatched confirmation', mismatch.status === 400, `HTTP ${mismatch.status}`);

  const changed = await req('PUT', '/users/change-password', firstToken, {
    currentPassword: PASSWORD,
    newPassword: 'AnotherStrong!2026',
    confirmPassword: 'AnotherStrong!2026',
  });
  record('Change password succeeds', changed.status === 200, `HTTP ${changed.status}`);
  record('Change password revokes other sessions', changed.data?.sessionsRevoked === true);

  const oldSession = await req('GET', '/auth/me', firstToken);
  record('Previous access token is invalid after change', oldSession.status === 401, `HTTP ${oldSession.status}`);
  const oldRefresh = await req('POST', '/auth/refresh', firstRefresh);
  record('Previous refresh token is invalid after change', oldRefresh.status === 401, `HTTP ${oldRefresh.status}`);
  const oldPasswordLogin = await login(changeEmail, PASSWORD);
  record('Old password no longer works', oldPasswordLogin.status === 401);
  const newPasswordLogin = await login(changeEmail, 'AnotherStrong!2026');
  record('New password works', newPasswordLogin.status === 200 && Boolean(newPasswordLogin.data?.accessToken));

  // ---- Forgot / reset / single use / expiry ------------------------------
  const forgot1 = await req('POST', '/auth/password/forgot', null, { email: changeEmail });
  record('Forgot password returns a generic success', forgot1.status === 200 && Boolean(forgot1.data?.message));
  record('Development reset token issued only outside production', typeof forgot1.data?.devToken === 'string');
  const token1 = forgot1.data?.devToken;

  const unknown = await req('POST', '/auth/password/forgot', null, { email: `${RUN}-missing@example.test` });
  record(
    'Unknown email response is generic',
    unknown.status === 200 && unknown.data?.message === forgot1.data?.message && !unknown.data?.devToken,
  );

  const forgot2 = await req('POST', '/auth/password/forgot', null, { email: changeEmail });
  const token2 = forgot2.data?.devToken;
  const superseded = await req('POST', '/auth/password/reset', null, { token: token1, newPassword: 'ResetOnce!2026x' });
  record('Issuing a new reset token invalidates the previous one', superseded.status === 400, `HTTP ${superseded.status}`);

  await prisma.user.update({
    where: { email: changeEmail },
    data: { resetPasswordExpiry: new Date(Date.now() - 60_000) },
  });
  const expired = await req('POST', '/auth/password/reset', null, { token: token2, newPassword: 'ResetTwice!2026x' });
  record('Expired reset token is rejected', expired.status === 400, `HTTP ${expired.status}`);

  const forgot3 = await req('POST', '/auth/password/forgot', null, { email: changeEmail });
  const token3 = forgot3.data?.devToken;
  const weakReset = await req('POST', '/auth/password/reset', null, { token: token3, newPassword: 'weak' });
  record('Reset enforces password strength', weakReset.status === 400, `HTTP ${weakReset.status}`);
  const reset = await req('POST', '/auth/password/reset', null, { token: token3, newPassword: 'ResetThrice!2026x' });
  record('Valid reset token updates the password', reset.status === 200, `HTTP ${reset.status}`);
  const reused = await req('POST', '/auth/password/reset', null, { token: token3, newPassword: 'ResetReuse!2026xx' });
  record('Reset token is single-use', reused.status === 400, `HTTP ${reused.status}`);
  const resetLogin = await login(changeEmail, 'ResetThrice!2026x');
  record('Login works with the reset password', resetLogin.status === 200);

  // ---- Create password ----------------------------------------------------
  const createEmail = `${RUN}-create@example.test`;
  await register(createEmail, 'Phase 6 Create Advocate');
  const createForgot = await req('POST', '/auth/password/forgot', null, { email: createEmail });
  const createToken = createForgot.data?.devToken;
  record('Invitation/reset token issued for create-password', typeof createToken === 'string');

  const createMismatch = await req('POST', '/auth/password/create', null, {
    token: createToken,
    newPassword: 'CreatedPass!2026',
    confirmPassword: 'CreatedOther!2026',
  });
  record('Create password rejects mismatched confirmation', createMismatch.status === 400, `HTTP ${createMismatch.status}`);
  const createWeak = await req('POST', '/auth/password/create', null, {
    token: createToken,
    newPassword: 'short',
    confirmPassword: 'short',
  });
  record('Create password enforces strength policy', createWeak.status === 400, `HTTP ${createWeak.status}`);
  const created = await req('POST', '/auth/password/create', null, {
    token: createToken,
    newPassword: 'CreatedPass!2026',
    confirmPassword: 'CreatedPass!2026',
  });
  record('Create password succeeds with a valid token', created.status === 200, `HTTP ${created.status}`);
  const createReuse = await req('POST', '/auth/password/create', null, {
    token: createToken,
    newPassword: 'CreatedAgain!2026',
    confirmPassword: 'CreatedAgain!2026',
  });
  record('Create-password token is single-use', createReuse.status === 400, `HTTP ${createReuse.status}`);
  const createLogin = await login(createEmail, 'CreatedPass!2026');
  record('Created password can sign in', createLogin.status === 200);

  const noToken = await req('POST', '/auth/password/create', null, {
    newPassword: 'NoTokenPass!2026',
    confirmPassword: 'NoTokenPass!2026',
  });
  record('Create password requires a token', noToken.status === 400, `HTTP ${noToken.status}`);

  // ---- Email verification readiness --------------------------------------
  const verifyEmail = `${RUN}-verify@example.test`;
  await register(verifyEmail, 'Phase 6 Verify Advocate');
  const verifyLogin = await login(verifyEmail, PASSWORD);
  const verifyToken = verifyLogin.data?.accessToken;
  const unauthStatus = await req('GET', '/auth/email/verification/status', null);
  record('Email verification status requires authentication', unauthStatus.status === 401);

  const statusBefore = await req('GET', '/auth/email/verification/status', verifyToken);
  record(
    'New account starts unverified',
    statusBefore.status === 200 && statusBefore.data?.isEmailVerified === false,
    statusBefore.data?.status,
  );
  const verifyRequest = await req('POST', '/auth/email/verification/request', verifyToken);
  record('Verification request succeeds honestly', verifyRequest.status === 200, `HTTP ${verifyRequest.status}`);
  record(
    'Verification reports missing SMTP instead of pretending delivery',
    verifyRequest.data?.emailConfigured === false,
    verifyRequest.data?.message,
  );
  const verifyLinkToken = verifyRequest.data?.devToken;
  record('Development verification token available outside production', typeof verifyLinkToken === 'string');

  const verify = await req('POST', '/auth/email/verification/verify', null, { token: verifyLinkToken });
  record('Verification token marks the email verified', verify.status === 200, `HTTP ${verify.status}`);
  const statusAfter = await req('GET', '/auth/email/verification/status', verifyToken);
  record(
    'Verified status is persisted',
    statusAfter.status === 200 && statusAfter.data?.isEmailVerified === true && Boolean(statusAfter.data?.emailVerifiedAt),
  );
  const verifyReuse = await req('POST', '/auth/email/verification/verify', null, { token: verifyLinkToken });
  record('Verification token is single-use', verifyReuse.status === 400, `HTTP ${verifyReuse.status}`);
  const badVerify = await req('POST', '/auth/email/verification/verify', null, { token: 'not-a-real-token' });
  record('Invalid verification token is rejected', badVerify.status === 400, `HTTP ${badVerify.status}`);

  await cleanupUser(changeEmail);
  await cleanupUser(createEmail);
  await cleanupUser(verifyEmail);
}

main()
  .catch((error) => {
    failed += 1;
    console.error('FAIL  Unhandled test error:', error?.message || error);
  })
  .finally(async () => {
    await prisma.$disconnect();
    console.log(`\nPhase 6 auth tests: ${passed} passed, ${failed} failed.`);
    process.exitCode = failed > 0 ? 1 : 0;
  });
