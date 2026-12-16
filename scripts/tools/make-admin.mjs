/**
 * DEPRECATED — DO NOT USE.
 *
 * This legacy helper promoted any existing account by directly writing the
 * `role` column and (optionally) appending the email to ADMIN_EMAILS. That
 * bypassed the one-time bootstrap lock, wrote no audit trail and did not
 * revoke existing sessions, so it is no longer safe.
 *
 * Use the audited, locked bootstrap instead (run from api/, server-side only):
 *
 *   ADMIN_EMAIL="owner@example.com" \
 *   ADMIN_PASSWORD='Use-A-Strong-Passw0rd!2026' \
 *   ADMIN_BOOTSTRAP_CONFIRM=CONFIRM \
 *   node scripts/bootstrap-admin.cjs
 *
 * Or, from api/:
 *   npm run admin:bootstrap
 *
 * After the first active SUPER_ADMIN exists, bootstrap is locked. Create or
 * promote additional administrators from Admin Portal → Administrator
 * Accounts (all changes are audited and revoke existing sessions).
 */
console.error(
  [
    '',
    '[make-admin] This script has been retired for security reasons.',
    '[make-admin] Use the locked, audited one-time bootstrap instead:',
    '[make-admin]   cd api',
    '[make-admin]   ADMIN_EMAIL="owner@example.com" \\',
    "[make-admin]   ADMIN_PASSWORD='Use-A-Strong-Passw0rd!2026' \\",
    '[make-admin]   ADMIN_BOOTSTRAP_CONFIRM=CONFIRM \\',
    '[make-admin]   node scripts/bootstrap-admin.cjs',
    '',
    '[make-admin] After the first SUPER_ADMIN exists, use Admin Portal →',
    '[make-admin] Administrator Accounts for any further role changes.',
    '',
  ].join('\n'),
);
process.exit(1);
