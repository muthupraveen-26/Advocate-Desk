# Final First Commit Content Audit

**Project:** Advocate Desk
**Repository:** `%USERPROFILE%\Desktop\Advocate Desk - Public Release`
**Date:** 16 December 2026
**Mode:** Read-only. No project file was modified, staged, committed or published. `git add --dry-run -A` was used only to preview the candidate set.

> Machine-specific paths are written with `%USERPROFILE%` in this report to avoid embedding a local account name.

---

## 1. Repository and candidate count

| Item | Result |
|---|---|
| `git rev-parse --show-toplevel` (exit 0) | The public-release directory (verified correct) |
| Candidate method | `git ls-files --others --exclude-standard` |
| **Exact candidate file count** | **252** |
| `git add --dry-run -A` exit code | **0** |
| Dry-run output lines | **252** (one per candidate) |
| Files staged after dry-run (`git diff --cached --name-only`) | **0** |
| Ignored files (`git ls-files --others --ignored --exclude-standard`) | **62,941** |

The candidate set is exactly 252 files; the dry-run proposed the same 252 and staged nothing.

### Candidate files by top-level area

| Area | Files |
|---|---:|
| `api/` | 138 |
| `web/` | 82 |
| `scripts/` | 13 |
| `docs/` | 13 |
| Root files (`.env.example`, `.gitignore`, `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docker-compose.yml`) | 6 |
| **Total** | **252** |

---

## 2. Complete candidate file list (252)

- `.env.example`
- `.gitignore`
- `api/.env.example`
- `api/.npmrc`
- `api/.swcrc`
- `api/nest-cli.json`
- `api/package.json`
- `api/package-lock.json`
- `api/prisma/legacy-migrations/20261105000000_document_revision_entitlement/migration.sql`
- `api/prisma/legacy-migrations/20261113000000_init/migration.sql`
- `api/prisma/legacy-migrations/20261113010000_template_bilingual_names/migration.sql`
- `api/prisma/legacy-migrations/20261114000000_phase2_payments_refunds/migration.sql`
- `api/prisma/legacy-migrations/20261114100000_phase3_admin_rbac/migration.sql`
- `api/prisma/legacy-migrations/20261116000000_phase5_simplified_workflow/migration.sql`
- `api/prisma/legacy-migrations/20261117000000_client_phone_index/migration.sql`
- `api/prisma/legacy-migrations/20261118000000_phase6_auth_email_otp/migration.sql`
- `api/prisma/migrations/20261216000000_baseline/migration.sql`
- `api/prisma/migrations/migration_lock.toml`
- `api/prisma/migrations/README.md`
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
- `api/src/modules/admin/admin.controller.ts`
- `api/src/modules/admin/admin.module.ts`
- `api/src/modules/admin/admin.service.ts`
- `api/src/modules/admin/admin-auth.controller.ts`
- `api/src/modules/admin/admin-auth.service.ts`
- `api/src/modules/admin/system.controller.ts`
- `api/src/modules/admin/system-health.service.ts`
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
- `api/src/modules/courts/dto/create-court.dto.ts`
- `api/src/modules/courts/dto/create-court-category.dto.ts`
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
- `CONTRIBUTING.md`
- `docker-compose.yml`
- `docs/deployment/production-deployment.md`
- `docs/FINAL_BUG_FIX_REPORT.md`
- `docs/FINAL_CLEAN_INSTALL_REMEDIATION_REPORT.md`
- `docs/FINAL_FOLDER_STRUCTURE.md`
- `docs/FINAL_GITHUB_PUBLICATION_SIMULATION.md`
- `docs/FINAL_GITHUB_PUBLICATION_SIMULATION_V2.md`
- `docs/FINAL_INDEPENDENT_PUBLIC_RELEASE_AUDIT.md`
- `docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md`
- `docs/FINAL_PUBLIC_SECURITY_AUDIT.md`
- `docs/FINAL_PUBLICATION_READINESS_DECISION.md`
- `docs/FINAL_RELEASE_READINESS_REPORT.md`
- `docs/integrations/razorpay.md`
- `docs/integrations/superdoc.md`
- `README.md`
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
- `SECURITY.md`
- `web/.env.example`
- `web/.gitignore`
- `web/eslint.config.mjs`
- `web/next.config.ts`
- `web/package.json`
- `web/package-lock.json`
- `web/public/brand/advocate-desk-app-icon.svg`
- `web/public/brand/advocate-desk-logo.svg`
- `web/public/brand/advocate-desk-logo-inverse.svg`
- `web/public/brand/advocate-desk-mark.svg`
- `web/README.md`
- `web/scripts/ui-security-tests.mjs`
- `web/src/app/admin/(portal)/admins/page.tsx`
- `web/src/app/admin/(portal)/advocates/page.tsx`
- `web/src/app/admin/(portal)/advocate-templates/page.tsx`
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

## 3. Security findings

| Category | Result |
|---|---|
| Real credentials / API keys / private keys / live tokens | **0** |
| Personal account names or user-profile paths | **1 file — see finding S1** |
| Non-example environment files | **0** (only `.env.example`, `api/.env.example`, `web/.env.example`) |
| Databases / uploads / user documents | **0** |
| Logs / backups / temp files | **0** |
| AI-agent histories / prompts / machine metadata | **0** |
| Internal verification artifacts / archived reports | **0** (`verification/`, `docs/archive/` excluded) |

### Finding S1 — machine-specific path in a newly added report (RESOLVED in Phase 2A)

`docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md` (added in Phase 1) originally embedded the local Windows account name and a full user-profile path in 7 lines. **This was corrected in Phase 2A:** the report now uses neutral descriptions ("the public-release project directory", "the original project directory") and contains no account name or user-profile path. Final re-scan results are in §11.

### Reviewed and benign (not secrets)

- Several test scripts under `scripts/testing/` and `api/scripts/tests/` contain hard-coded **fake test passwords** and fixture credentials used only against disposable test accounts. They are not production secrets, are pre-existing, and are part of the approved source set.
- Source lines such as `secret = generateTotpSecret(...)` and `password = assertStrongPassword(...)` are variable assignments/helpers, not literal credentials.

No secret value is reproduced in this report.

---

## 4. Proprietary licensing findings

| Check | Result |
|---|---|
| `api/package.json` | `"private": true`, `"license": "UNLICENSED"` |
| `web/package.json` | `"private": true`, `"license": "UNLICENSED"` |
| `LICENSE` / `LICENCE` / `COPYING` / `NOTICE` / `THIRD-PARTY` files | **None** in the candidate set |
| Open-source licence text introduced | **None** |
| `README.md` / `CONTRIBUTING.md` | Describe the project as proprietary |

The only occurrences of open-source licence names are explicit negations in the audit reports ("No MIT, Apache, GPL … licence was added"). The `UNLICENSED` npm marker is not the Unlicense.

---

## 5. Large and generated files

| File | Size | Assessment |
|---|---:|---|
| `api/package-lock.json` | 390,202 B | Required lockfile |
| `web/package-lock.json` | 250,511 B | Required lockfile |
| `web/src/styles/superdoc.css` | 106,149 B | Source asset |
| `web/src/components/documents/WordEditor.tsx` | 83,327 B | Source component |

Total candidate size: **2,765,527 bytes**.

No `node_modules/`, `web/.next/`, `api/dist/`, `*.tsbuildinfo` or `web/next-env.d.ts` is present in the candidate set. `api/.npmrc` contains only `legacy-peer-deps=true`. There are no unusually large or generated artifacts beyond the two normal lockfiles.

---

## 6. Final release reports included

All required reports are present in the candidate set:

- `docs/FINAL_CLEAN_INSTALL_REMEDIATION_REPORT.md`
- `docs/FINAL_GITHUB_PUBLICATION_SIMULATION_V2.md`
- `docs/FINAL_INDEPENDENT_PUBLIC_RELEASE_AUDIT.md`
- `docs/FINAL_PUBLICATION_READINESS_DECISION.md`
- `docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md`

Also present: `FINAL_BUG_FIX_REPORT.md`, `FINAL_FOLDER_STRUCTURE.md`, `FINAL_GITHUB_PUBLICATION_SIMULATION.md`, `FINAL_PUBLIC_SECURITY_AUDIT.md`, `FINAL_RELEASE_READINESS_REPORT.md`, plus the deployment and integration guides.

---

## 7. Difference from the previous 251-file inventory

| Change | File |
|---|---|
| Added (+1) | `docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md` |
| Removed | none |

A set comparison against the approved 251-file inventory shows exactly one addition and no removals. The increase 251 → 252 is fully explained by the Phase 1 report. No previously excluded file became eligible.

---

## 8. Ignored files remain excluded

Git confirms 62,941 ignored files, including:

| Path | Ignored files |
|---|---:|
| `api/node_modules/` | 29,963 |
| `web/node_modules/` | 31,154 |
| `web/.next/` | 1,465 |
| `api/dist/` | 206 |
| `verification/` | 106 |
| `api/uploads/` | 30 |
| `docs/archive/` | 12 |

Exact-membership checks confirm `api/.env`, `web/.env.local` and `api/prisma/dev.db` are ignored, and no candidate path falls under an uploads, verification, archive, dependency or build directory.

---

## 9. Final recommendation

### **APPROVE STAGING** (updated in Phase 2A)

The candidate set is confidential, correctly licensed and free of real secrets, databases, uploads, builds and internal artifacts. The single required correction from the original audit — finding S1, the machine-specific path — **was applied in Phase 2A** and re-verified (see §11). The set may now be approved for staging.

Nothing was staged, committed, configured as a remote, pushed or published during this audit or the correction.

---

## 10. Note on this report

This audit report was created after the 252-file candidate set was captured. It becomes an additional eligible file and remains untracked and unstaged; it is not part of the original 252-file list above.

---

## 11. Phase 2A correction and final scan (addendum)

**Correction applied:** `docs/FINAL_LOCAL_GIT_INITIALIZATION_REPORT.md` was edited to remove the local Windows account name and user-profile paths (7 lines across the header, initialization result, working-directory row and safety attestation). Neutral wording is now used ("the public-release project directory", "the original project directory"). Timestamps, file sizes, migration results and all verification conclusions were preserved. The file was backed up before editing.

**Final scan after the correction** (all currently eligible Git files):

| Measure | Result |
|---|---:|
| Candidate files (includes this audit report) | **253** |
| Text files scanned | **252** |
| Characters scanned | **2,732,790** |
| Personal machine paths / account name findings | **0** |
| Secret findings (keys, tokens, JWT literals, NUL bytes) | **0** |
| Eligible non-example `.env` files | **0** |
| Eligible databases / uploads / archives / verification | **0** |
| Ignored files | **62,941** |

`git status` confirms **0 staged files**; `git log` still exits `128` (no commits); `git remote -v` returns **0** lines (no remote). The original project directory still has no `.git` and its timestamp is unchanged (`2026-11-17 20:24:32`); `api/prisma/dev.db` is unchanged (958,464 bytes, `2026-12-15 22:19:00`).

The candidate count moved from 252 (Phase 2 capture) to 253 because this audit report itself now exists as an eligible file. Redaction did not change the count. Recommendation: **APPROVE STAGING**.
