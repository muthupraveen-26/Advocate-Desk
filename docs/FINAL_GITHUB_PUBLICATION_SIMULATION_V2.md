# Final GitHub Publication Simulation — V2

**Project:** Advocate Desk — public-release readiness re-audit  
**Directory:** `Desktop/Advocate Desk - Public Release`  
**Date:** 16 December 2026  
**Mode:** Read-only against the project after remediation; verification performed in a separate clean export. The simulation itself did not initialize Git. A local repository was initialized later, purely to verify the publication inventory; nothing has been committed, pushed, published or deployed.

---

## 1. Final recommendation

> ## **READY FOR GITHUB PUBLICATION**

The public source set contains no credentials, databases, uploads, QA evidence or archived internal reports, and a clean export built from the eligible files installs, migrates a fresh database, builds both applications and passes the API and web TypeScript checks. The four documentation/safety corrections identified by the independent audit (baseline-adoption pre-check, `typecheck` naming, legacy-migration wording, web-lint disclosure) have since been applied. Runtime items that this environment could not exercise (Docker, Node 20) remain **NOT VERIFIED**. The consolidated decision is in `FINAL_PUBLICATION_READINESS_DECISION.md`.

This supersedes the **NOT APPROVED** result in `FINAL_GITHUB_PUBLICATION_SIMULATION.md`, which was blocked by the UTF-16 migration encoding and the broken migration chain.

---

## 2. Exact publication inventory

| Measure | Count |
|---|---:|
| All files in the working tree at final inventory (excluding `.git/` internals) | **63,194** |
| Excluded by `.gitignore` rules | **62,941** |
| **Eligible for publication (including all reports)** | **253** |

The inventory is taken from the initialized local repository: `git ls-files --others --exclude-standard` (253) and `git ls-files --others --ignored --exclude-standard` (62,941), which sum to the 63,194 working-tree files outside `.git/`. The rules applied are the root `.gitignore` plus `web/.gitignore` with Git-native matching, so directory exclusions are inherited.

### Eligible files by top-level area

| Area | Files |
|---|---:|
| `api/` | 138 |
| `web/` | 82 |
| `scripts/` | 13 |
| `docs/` | 14 |
| Root (`README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docker-compose.yml`, `.gitignore`, `.env.example`) | 6 |
| **Total** | **253** |

The remediation added two eligible files (`.env.example`, `api/prisma/migrations/20261216000000_baseline/migration.sql`), moved eight migration files into `api/prisma/legacy-migrations/` without changing the total (seven byte-identical to their backups; one re-encoded UTF-16LE→UTF-8 with SQL content preserved), and added the final reports. Since the previous 251-file snapshot, two reports were added — `FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md` and `FINAL_FIRST_COMMIT_CONTENT_AUDIT.md` — bringing the eligible total to 253. The complete eligible list is in §11.

---

## 3. Ignore-rule and exclusion verification

Only two ignore files exist: root `.gitignore` and `web/.gitignore`. No `.gitattributes` or `.gitmodules` exists. A local `.git/` directory is present from `git init`, but it is never part of the eligible set (Git excludes its own metadata) and is never published. Negations remain limited to the env templates and unused `.yarn` exceptions.

| Excluded category | Files | Rule |
|---|---:|---|
| `node_modules/` | 61,117 | `node_modules/` |
| `web/.next/` | 1,465 | `.next/` |
| `api/dist/` | 206 | `dist/` |
| `verification/` | 106 | `verification/` |
| `docs/archive/` | 12 | `docs/archive/` |
| `api/uploads/` | 30 | `api/uploads/` |
| Local env (`api/.env`, `web/.env.local`) | 2 | `.env` / `.env.*` |
| SQLite database (`api/prisma/dev.db`) | 1 | `*.db` |
| `web/tsconfig.tsbuildinfo` | 1 | `*.tsbuildinfo` |
| `web/next-env.d.ts` | 1 | `web/.gitignore` |
| **Total excluded** | **62,941** | — |

Verified absent from the clean export: `api/prisma/dev.db`, `api/uploads`, `verification`, `docs/archive`, `node_modules`, `.next`, `api/dist`. No logs, backups, `tmp-*`, prompt/session metadata, keys, certificates or AI development files are present outside dependency/build folders. No non-example `.env` file is eligible; only `.env.example`, `api/.env.example` and `web/.env.example` are.

---

## 4. Sensitive-data scan

Every eligible text file was scanned for private keys, AWS/Razorpay/Google/Slack/OpenAI/GitHub tokens, JWT literals, the local username, Windows user paths and NUL bytes.

| Scan | Result |
|---|---|
| Eligible files | 253 |
| Text files scanned | 252 |
| Characters scanned | 2,735,323 |
| Findings | **0** |
| Non-example `.env` files eligible | **0** |

New files introduced by remediation (baseline SQL, legacy migrations, root `.env.example`, reports) were included. Placeholder values remain non-secret: `change_me_to_a_long_random_password` is explicitly a placeholder. The only secret-looking constants in the source are the two documented development JWT placeholders in `api/src/config/env.validation.ts`, which production validation rejects and which are not credentials.

---

## 5. Clean-export verification summary

Full commands, logs and exit codes are in `FINAL_CLEAN_INSTALL_REMEDIATION_REPORT.md` §8. The authoritative clean export contained only the eligible files plus env files created from the examples.

| Check | Exit | Result |
|---|---:|---|
| API `npm ci` | **0** | 788 packages |
| Web `npm ci` | **0** | 409 packages |
| `prisma validate` | **0** | Valid |
| `prisma generate` | **0** | Client generated |
| `prisma migrate deploy` (temp DB) | **0** | Baseline applied |
| `prisma migrate dev` (temp DB) | **0** | In sync with schema |
| Schema drift check | **0** | No difference |
| API `npm run build` | **0** | Built |
| API `npm run typecheck` | **0** | `tsc --noEmit` |
| Web `npx tsc --noEmit` | **0** | No diagnostics |
| Web `npm run build` | **0** | Built |
| Web `npm run lint` (not a gate) | **1** | ESLint ran; 413 pre-existing errors / 46 warnings |
| Compose YAML/var check | **0** | 2 services, 4 documented variables |

No migration was executed against `api/prisma/dev.db`.

---

## 6. Documentation accuracy after remediation

| Document | Result |
|---|---|
| `README.md` | Correct: install order, `DATABASE_URL` behaviour, migration commands, Docker Compose root `.env` setup, build/start commands |
| `CONTRIBUTING.md` | Correct: API `npm run typecheck` (TypeScript) and build documented; web type-check/build documented; web ESLint explicitly described as currently failing on pre-existing violations, not a passing gate; API has no unit-test runner |
| `SECURITY.md` | Accurate and unchanged |
| `docs/deployment/production-deployment.md` | Correct `DATABASE_URL`/Prisma semantics, baseline migration, and a safe existing-database adoption procedure with a mandatory zero-drift pre-check |
| `api/prisma/migrations/README.md` | Documents the baseline, the legacy archive (seven byte-identical, one re-encoded), and both fresh and existing database paths with the drift gate |
| `web/README.md` | Accurate; `tsc`, build and lint verified in the clean export |
| Root `.env.example` | Exactly the four variables consumed by `docker-compose.yml`, with safe placeholders |

No OSS licence was added. Both package manifests remain `"private": true` / `"license": "UNLICENSED"`, and the proprietary wording is consistent. The `UNLICENSED` npm marker is not the Unlicense.

---

## 7. Remaining warnings

1. **Legacy migrations are published but not applied.** `api/prisma/legacy-migrations/` is intentionally retained for audit (seven files byte-identical to their backups; one re-encoded UTF-16LE→UTF-8 with SQL preserved); the old chain is not fresh-installable because `init` is a partial squash. Existing `db push` databases must be backed up and adopted with `prisma migrate resolve --applied 20261216000000_baseline` **only after** `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` reports no difference. `resolve` records history only and never creates tables.
2. **Checksum history.** The corrected first migration has different bytes from the old UTF-16 file. No local database records it (`api/prisma/dev.db` has no `_prisma_migrations` table), and migration tests used disposable databases.
3. **Node 26.1.0 used for verification.** README requires Node 20+; the minimum version was not separately exercised.
4. **Docker runtime unavailable.** Compose was YAML-validated and variable-checked, not started. PostgreSQL remains optional; the API uses SQLite.
5. **`web/next-env.d.ts` is generated, not committed.** Both the type check and build pass around its absence.
6. **No root workspace package.** Commands remain scoped to `api/` and `web/`.
7. **Pre-existing web ESLint violations.** `web npm run lint` exits `1` with 413 errors / 46 warnings across 51 files (353 `no-explicit-any`, 20 `no-unused-vars`, 14 `react-hooks/exhaustive-deps`, 7 `react/no-unescaped-entities`, 2 `react-hooks/rules-of-hooks`). It is now documented as a non-gating cleanup task; it does not affect install, type check or production build.

None of these expose data or break the documented clean install.

---

## 8. Git and original-directory status

| Check | Result |
|---|---|
| `.git` directory | Present in the public-release directory only (`git init`, local repository) |
| Git commits | None (`git log` exits 128 — branch `master` has no commits) |
| Staged files | None (`git diff --cached --name-only` empty) |
| Git remotes | None (`git remote -v` empty) |
| Push / publish / deploy | None performed |
| Clean export | OS temp directory, eligible files only |
| Original `Desktop/Advocate Desk` | Untouched; no `.git`; LastWriteTime `2026-11-17 20:24:32` |
| Local database `api/prisma/dev.db` | Untouched; 958,464 bytes, `2026-12-15 22:19:00` |
| Project files changed | Only the remediation and report files listed in the remediation report |

The local repository exists purely to verify the publication inventory; nothing has been staged, committed, pushed or connected to any remote.

---

## 9. Final verdict

| Area | Verdict |
|---|---|
| Confidentiality / ignore rules | **PASS** — no secrets, local data, uploads, databases or internal evidence |
| Licence / ownership | **PASS** — proprietary, no OSS licence |
| Clean-clone installability | **PASS** — installs, migrates, builds and passes API/web TypeScript checks |
| Documentation accuracy | **PASS** — adoption safety, `typecheck` naming, legacy wording and web-lint disclosure all corrected |
| Docker Compose runtime | **NOT VERIFIED** — statically validated only (Docker unavailable) |
| Node 20 compatibility | **NOT VERIFIED** — verification used Node 26.1.0 |

**READY FOR GITHUB PUBLICATION.** The two NOT VERIFIED items are environment limitations, not project defects; see `FINAL_PUBLICATION_READINESS_DECISION.md` for the consolidated decision and evidence.

---

## 10. Inspection notes

- The remediation did not modify any route, component, service or document feature.
- The three previously fixed bugs (BUG-01, BUG-02, BUG-03) remain present and verified by source markers.
- The clean export excluded the local database, uploads, QA evidence, archived reports, builds, dependencies and env secrets.
- Backup copies of every modified file exist in `%TEMP%\ad-remediation-backup\`.

---

## 11. Complete eligible file list

- `.env.example`
- `.gitignore`
- `CONTRIBUTING.md`
- `README.md`
- `SECURITY.md`
- `api/.env.example`
- `api/.npmrc`
- `api/.swcrc`
- `api/nest-cli.json`
- `api/package-lock.json`
- `api/package.json`
- `api/prisma/legacy-migrations/20261105000000_document_revision_entitlement/migration.sql`
- `api/prisma/legacy-migrations/20261113000000_init/migration.sql`
- `api/prisma/legacy-migrations/20261113010000_template_bilingual_names/migration.sql`
- `api/prisma/legacy-migrations/20261114000000_phase2_payments_refunds/migration.sql`
- `api/prisma/legacy-migrations/20261114100000_phase3_admin_rbac/migration.sql`
- `api/prisma/legacy-migrations/20261116000000_phase5_simplified_workflow/migration.sql`
- `api/prisma/legacy-migrations/20261117000000_client_phone_index/migration.sql`
- `api/prisma/legacy-migrations/20261118000000_phase6_auth_email_otp/migration.sql`
- `api/prisma/migrations/20261216000000_baseline/migration.sql`
- `api/prisma/migrations/README.md`
- `api/prisma/migrations/migration_lock.toml`
- `api/prisma/schema.prisma`
- `api/scripts/maintenance/backfill-advocate-codes.cjs`
- `api/scripts/maintenance/bootstrap-admin.cjs`
- `api/scripts/maintenance/check-restart-reminder.cjs`
- `api/scripts/maintenance/clean-restart-check.cjs`
- `api/scripts/maintenance/cleanup-auth-test-data.cjs`
- `api/scripts/maintenance/seed-auth-test-data.cjs`
- `api/scripts/maintenance/seed-restart-reminder.cjs`
- `api/scripts/tests/admin-rbac-security-tests.cjs`
- `api/scripts/tests/admin-rbac-test-fixtures.cjs`
- `api/scripts/tests/apply-admin-rbac-schema.cjs`
- `api/scripts/tests/apply-payments-schema.cjs`
- `api/scripts/tests/auth-email-otp-tests.cjs`
- `api/scripts/tests/legal-search-tests.cjs`
- `api/scripts/tests/simplified-workflow-tests.cjs`
- `api/scripts/tests/test-data-isolation-tests.cjs`
- `api/src/app.module.ts`
- `api/src/common/advocate-id.ts`
- `api/src/common/password-policy.ts`
- `api/src/common/timezone.ts`
- `api/src/config/env.validation.ts`
- `api/src/main.ts`
- `api/src/modules/admin/admin-auth.controller.ts`
- `api/src/modules/admin/admin-auth.service.ts`
- `api/src/modules/admin/admin.controller.ts`
- `api/src/modules/admin/admin.module.ts`
- `api/src/modules/admin/admin.service.ts`
- `api/src/modules/admin/system-health.service.ts`
- `api/src/modules/admin/system.controller.ts`
- `api/src/modules/admin/totp.ts`
- `api/src/modules/auth/admin-permissions.ts`
- `api/src/modules/auth/auth.controller.ts`
- `api/src/modules/auth/auth.module.ts`
- `api/src/modules/auth/auth.service.ts`
- `api/src/modules/auth/decorators/require-admin-permissions.decorator.ts`
- `api/src/modules/auth/dto/login.dto.ts`
- `api/src/modules/auth/dto/register.dto.ts`
- `api/src/modules/auth/guards/admin.guard.ts`
- `api/src/modules/auth/guards/jwt-auth.guard.ts`
- `api/src/modules/auth/guards/refresh-token.guard.ts`
- `api/src/modules/auth/strategies/jwt.strategy.ts`
- `api/src/modules/auth/strategies/refresh-token.strategy.ts`
- `api/src/modules/calendar/calendar.controller.ts`
- `api/src/modules/calendar/calendar.module.ts`
- `api/src/modules/calendar/calendar.service.ts`
- `api/src/modules/cases/cases.controller.ts`
- `api/src/modules/cases/cases.module.ts`
- `api/src/modules/cases/cases.service.ts`
- `api/src/modules/cases/dto/create-case.dto.ts`
- `api/src/modules/cases/dto/update-case.dto.ts`
- `api/src/modules/clients/clients.controller.ts`
- `api/src/modules/clients/clients.module.ts`
- `api/src/modules/clients/clients.service.ts`
- `api/src/modules/courts/courts.controller.ts`
- `api/src/modules/courts/courts.module.ts`
- `api/src/modules/courts/courts.service.ts`
- `api/src/modules/courts/dto/create-court-category.dto.ts`
- `api/src/modules/courts/dto/create-court.dto.ts`
- `api/src/modules/dashboard/dashboard.controller.ts`
- `api/src/modules/dashboard/dashboard.module.ts`
- `api/src/modules/dashboard/dashboard.service.ts`
- `api/src/modules/documents/admin.guard.ts`
- `api/src/modules/documents/document-payments.controller.ts`
- `api/src/modules/documents/document-payments.service.ts`
- `api/src/modules/documents/documents.controller.ts`
- `api/src/modules/documents/documents.module.ts`
- `api/src/modules/documents/documents.service.ts`
- `api/src/modules/documents/docx-engine.service.ts`
- `api/src/modules/documents/templates.controller.ts`
- `api/src/modules/documents/templates.service.ts`
- `api/src/modules/email/email.module.ts`
- `api/src/modules/email/email.service.ts`
- `api/src/modules/finance/finance.controller.ts`
- `api/src/modules/finance/finance.module.ts`
- `api/src/modules/finance/finance.service.ts`
- `api/src/modules/fonts/fonts.controller.ts`
- `api/src/modules/fonts/fonts.module.ts`
- `api/src/modules/fonts/fonts.service.ts`
- `api/src/modules/hearings/hearings.controller.ts`
- `api/src/modules/hearings/hearings.module.ts`
- `api/src/modules/hearings/hearings.service.ts`
- `api/src/modules/legal-library/legal-library.controller.ts`
- `api/src/modules/legal-library/legal-library.module.ts`
- `api/src/modules/legal-library/legal-library.service.ts`
- `api/src/modules/legal-library/legal-search.service.ts`
- `api/src/modules/notifications/notifications.controller.ts`
- `api/src/modules/notifications/notifications.module.ts`
- `api/src/modules/notifications/notifications.service.ts`
- `api/src/modules/otp/email-delivery.provider.ts`
- `api/src/modules/otp/otp.config.ts`
- `api/src/modules/otp/otp.controller.ts`
- `api/src/modules/otp/otp.module.ts`
- `api/src/modules/otp/otp.service.ts`
- `api/src/modules/rate-limit/rate-limit.module.ts`
- `api/src/modules/rate-limit/rate-limit.service.ts`
- `api/src/modules/refunds/refunds.controller.ts`
- `api/src/modules/refunds/refunds.module.ts`
- `api/src/modules/refunds/refunds.service.ts`
- `api/src/modules/reminders/reminders.controller.ts`
- `api/src/modules/reminders/reminders.module.ts`
- `api/src/modules/reminders/reminders.service.ts`
- `api/src/modules/search/search.controller.ts`
- `api/src/modules/search/search.module.ts`
- `api/src/modules/search/search.service.ts`
- `api/src/modules/speech/speech.module.ts`
- `api/src/modules/speech/speech.service.ts`
- `api/src/modules/staff/staff.controller.ts`
- `api/src/modules/staff/staff.module.ts`
- `api/src/modules/staff/staff.service.ts`
- `api/src/modules/storage/storage.module.ts`
- `api/src/modules/storage/storage.service.ts`
- `api/src/modules/tasks/tasks.controller.ts`
- `api/src/modules/tasks/tasks.module.ts`
- `api/src/modules/tasks/tasks.service.ts`
- `api/src/modules/users/users.controller.ts`
- `api/src/modules/users/users.module.ts`
- `api/src/modules/users/users.service.ts`
- `api/src/prisma/prisma.module.ts`
- `api/src/prisma/prisma.service.ts`
- `api/tsconfig.build.json`
- `api/tsconfig.json`
- `docker-compose.yml`
- `docs/FINAL_BUG_FIX_REPORT.md`
- `docs/FINAL_CLEAN_INSTALL_REMEDIATION_REPORT.md`
- `docs/FINAL_FIRST_COMMIT_CONTENT_AUDIT.md`
- `docs/FINAL_FOLDER_STRUCTURE.md`
- `docs/FINAL_GITHUB_PUBLICATION_SIMULATION.md`
- `docs/FINAL_GITHUB_PUBLICATION_SIMULATION_V2.md`
- `docs/FINAL_INDEPENDENT_PUBLIC_RELEASE_AUDIT.md`
- `docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md`
- `docs/FINAL_PUBLICATION_READINESS_DECISION.md`
- `docs/FINAL_PUBLIC_SECURITY_AUDIT.md`
- `docs/FINAL_RELEASE_READINESS_REPORT.md`
- `docs/deployment/production-deployment.md`
- `docs/integrations/razorpay.md`
- `docs/integrations/superdoc.md`
- `scripts/testing/backend-integration-test.mjs`
- `scripts/testing/core-acceptance.mjs`
- `scripts/testing/editor-dom-probe.mjs`
- `scripts/testing/editor-e2e.mjs`
- `scripts/testing/editor-revision-e2e.mjs`
- `scripts/testing/template-fidelity-test.mjs`
- `scripts/testing/template-marketplace-acceptance.mjs`
- `scripts/testing/template-marketplace-owner-integration.mjs`
- `scripts/testing/template-marketplace-ui-smoke.mjs`
- `scripts/testing/workflow-behavior-check.mjs`
- `scripts/testing/workflow-ui-smoke.mjs`
- `scripts/tools/make-admin.mjs`
- `scripts/tools/remove-starter-templates.mjs`
- `web/.env.example`
- `web/.gitignore`
- `web/README.md`
- `web/eslint.config.mjs`
- `web/next.config.ts`
- `web/package-lock.json`
- `web/package.json`
- `web/public/brand/advocate-desk-app-icon.svg`
- `web/public/brand/advocate-desk-logo-inverse.svg`
- `web/public/brand/advocate-desk-logo.svg`
- `web/public/brand/advocate-desk-mark.svg`
- `web/scripts/ui-security-tests.mjs`
- `web/src/app/admin/(portal)/admins/page.tsx`
- `web/src/app/admin/(portal)/advocate-templates/page.tsx`
- `web/src/app/admin/(portal)/advocates/page.tsx`
- `web/src/app/admin/(portal)/documents/page.tsx`
- `web/src/app/admin/(portal)/layout.tsx`
- `web/src/app/admin/(portal)/page.tsx`
- `web/src/app/admin/(portal)/payments/page.tsx`
- `web/src/app/admin/(portal)/refunds/page.tsx`
- `web/src/app/admin/(portal)/revenue/page.tsx`
- `web/src/app/admin/(portal)/security/page.tsx`
- `web/src/app/admin/(portal)/settings/page.tsx`
- `web/src/app/admin/(portal)/system/page.tsx`
- `web/src/app/admin/(portal)/templates/page.tsx`
- `web/src/app/admin/layout.tsx`
- `web/src/app/admin/login/page.tsx`
- `web/src/app/apple-icon.svg`
- `web/src/app/auth/create-password/page.tsx`
- `web/src/app/auth/forgot-password/page.tsx`
- `web/src/app/auth/login/page.tsx`
- `web/src/app/auth/register/page.tsx`
- `web/src/app/auth/reset-password/page.tsx`
- `web/src/app/auth/verify-email/page.tsx`
- `web/src/app/dashboard/admin/templates/page.tsx`
- `web/src/app/dashboard/calendar/page.tsx`
- `web/src/app/dashboard/cases/[id]/edit/page.tsx`
- `web/src/app/dashboard/cases/[id]/page.tsx`
- `web/src/app/dashboard/cases/new/page.tsx`
- `web/src/app/dashboard/cases/page.tsx`
- `web/src/app/dashboard/clients/[id]/edit/page.tsx`
- `web/src/app/dashboard/clients/[id]/page.tsx`
- `web/src/app/dashboard/clients/new/page.tsx`
- `web/src/app/dashboard/clients/page.tsx`
- `web/src/app/dashboard/courts/page.tsx`
- `web/src/app/dashboard/dashboard-shell.tsx`
- `web/src/app/dashboard/documents/[id]/page.tsx`
- `web/src/app/dashboard/documents/new/page.tsx`
- `web/src/app/dashboard/documents/page.tsx`
- `web/src/app/dashboard/finance/page.tsx`
- `web/src/app/dashboard/hearings/new/page.tsx`
- `web/src/app/dashboard/hearings/page.tsx`
- `web/src/app/dashboard/layout.tsx`
- `web/src/app/dashboard/library/page.tsx`
- `web/src/app/dashboard/page.tsx`
- `web/src/app/dashboard/profile/page.tsx`
- `web/src/app/dashboard/purchases/page.tsx`
- `web/src/app/dashboard/search/page.tsx`
- `web/src/app/dashboard/settings/page.tsx`
- `web/src/app/dashboard/tasks/[id]/edit/page.tsx`
- `web/src/app/dashboard/tasks/new/page.tsx`
- `web/src/app/dashboard/tasks/page.tsx`
- `web/src/app/dashboard/templates/[id]/page.tsx`
- `web/src/app/dashboard/templates/mine/page.tsx`
- `web/src/app/dashboard/templates/page.tsx`
- `web/src/app/favicon.ico`
- `web/src/app/globals.css`
- `web/src/app/icon.svg`
- `web/src/app/layout.tsx`
- `web/src/app/manifest.ts`
- `web/src/app/page.module.css`
- `web/src/app/page.tsx`
- `web/src/components/documents/WordEditor.tsx`
- `web/src/lib/api.ts`
- `web/src/lib/datetime.ts`
- `web/src/lib/razorpay.ts`
- `web/src/lib/speech.ts`
- `web/src/lib/store.ts`
- `web/src/lib/translations.ts`
- `web/src/styles/design-system.css`
- `web/src/styles/superdoc.css`
- `web/tsconfig.json`

---

*End of report.*
