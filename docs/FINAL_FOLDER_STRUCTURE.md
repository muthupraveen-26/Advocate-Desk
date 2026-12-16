# Final Folder Structure Report

**Project:** Advocate Desk — Public Release remediation
**Scope:** Folder and file naming audit, proposed structure, executed old → new mapping, dependency updates and final structure verification.

---

## 1. Principles Applied

- Every top-level and nested folder in the staging copy was inspected before renaming.
- Folders and files use clear, conventional, role-based names. Task/phase-numbered and ad-hoc probe names were removed from user-facing folders.
- No framework, Prisma, Next.js, import, config or build-tool path was renamed. Only documentation, scripts and QA evidence folders were reorganized.
- All script path dependencies were updated and syntax-checked; documentation, `api/package.json` and `README.md` references were updated to match.
- Internal QA evidence (`verification/`) and historical release reports (`docs/archive/`) remain on disk for traceability but are excluded from the public release through `.gitignore`.
- No open-source licence was added. Proprietary status is preserved (`"private": true`, `"license": "UNLICENSED"` in both `api/package.json` and `web/package.json`).

---

## 2. Proposed Structure (Before Renaming)

The target layout agreed before making changes was:

```text
Advocate Desk - Public Release/
├── api/                      # NestJS API, Prisma schema/migrations, local runtime data (excluded)
│   └── scripts/
│       ├── maintenance/      # Admin bootstrap, backfills, reminder/test-data utilities
│       └── tests/            # API integration/security test scripts
├── web/                      # Next.js frontend
│   ├── public/brand/         # Brand assets only (starter SVGs removed)
│   └── scripts/              # UI security test script only
├── docs/
│   ├── deployment/           # Production deployment guide
│   ├── integrations/         # Razorpay and SuperDoc guides
│   ├── archive/              # Historical release reports (internal, excluded)
│   └── FINAL_*.md            # Final remediation reports
├── scripts/
│   ├── testing/              # E2E, acceptance, integration and smoke scripts
│   └── tools/                # Local admin/maintenance utilities
├── verification/             # Internal QA evidence (excluded)
│   ├── baseline/             # Pre-remediation Phase 21 evidence + editor probes
│   └── remediation/          # Phase B remediation verification
├── docker-compose.yml
├── .gitignore
├── README.md
├── CONTRIBUTING.md
└── SECURITY.md
```

---

## 3. Executed Old → New Mapping

### 3.1 Root folder

| Old | New | Notes |
|---|---|---|
| `<Desktop>/Advocate Desk Public` | `<Desktop>/Advocate Desk - Public Release` | Staging root renamed after stopping servers and verifying no file locks. Original `Advocate Desk` directory untouched. All source changes preserved. |

### 3.2 QA evidence (`artifacts/` → `verification/`)

| Old | New |
|---|---|
| `artifacts/phase21/` (whole folder) | `verification/baseline/` |
| `artifacts/` (now empty) | Removed |
| `verification/baseline/stage1.cjs` | `verification/baseline/document-generation-setup.cjs` |
| `verification/baseline/stage2.cjs` | `verification/baseline/editor-lifecycle-and-uploads.cjs` |
| `verification/baseline/stage2b.cjs` | `verification/baseline/pdf-export-and-invalid-editor.cjs` |
| `verification/baseline/stage3.cjs` | `verification/baseline/regression-auth-and-navigation.cjs` |
| `verification/baseline/make-fixtures.cjs` | `verification/baseline/make-baseline-fixtures.cjs` |
| `verification/baseline/stage1-trace.json` | `verification/baseline/document-generation-trace.json` |
| `verification/baseline/stage2-trace.json` | `verification/baseline/editor-lifecycle-and-uploads-trace.json` |
| `verification/baseline/stage2b-trace.json` | `verification/baseline/pdf-export-and-invalid-editor-trace.json` |
| `verification/baseline/stage3-trace.json` | `verification/baseline/regression-auth-and-navigation-trace.json` |
| `artifacts/phase21/fixtures/phase21-dummy-template.docx` | `verification/baseline/fixtures/dummy-template.docx` |
| `artifacts/phase21/fixtures/phase21-dummy-upload.docx` | `verification/baseline/fixtures/dummy-upload.docx` |
| `artifacts/phase21/fixtures/phase21-invalid.docx` | `verification/baseline/fixtures/invalid.docx` |
| `artifacts/phase21/fixtures/phase21-unsupported.exe` | `verification/baseline/fixtures/unsupported.exe` |
| `artifacts/phase21/fixtures/phase21-empty.bin` | `verification/baseline/fixtures/empty.bin` |
| `verification/baseline/screenshots/`, `downloads/`, `editor-probes/` | Unchanged names (contents already descriptive) |
| — (new) | `verification/remediation/scripts/remediation-verification.cjs`, `fixtures/`, `results/`, `screenshots/`, `exports/` |

Scripts updated accordingly: fixture names, trace output names, state file (`baseline-state.json`), and baseline fixture source names in `verification/remediation/scripts/remediation-verification.cjs`.

### 3.3 Documentation (`docs/`)

| Old | New |
|---|---|
| `docs/PRODUCTION-DEPLOYMENT.md` | `docs/deployment/production-deployment.md` |
| `docs/razorpay-setup.md` | `docs/integrations/razorpay.md` |
| `docs/superdoc-capabilities.md` | `docs/integrations/superdoc.md` |
| `docs/ADVOCATE_DESK_FINAL_PUBLIC_RELEASE_AUDIT.md` | `docs/archive/pre-remediation-public-release-audit.md` |
| `docs/PUBLIC_RELEASE_FRONTEND_LINT_AUDIT.md` | `docs/archive/frontend-lint-audit.md` |
| `docs/PUBLIC_RELEASE_PHASE_12_REPORT.md` | `docs/archive/release-12-report.md` |
| `docs/PUBLIC_RELEASE_PHASE_13_REPORT.md` | `docs/archive/release-13-report.md` |
| `docs/PUBLIC_RELEASE_PHASE_14_VERIFICATION_REPORT.md` | `docs/archive/release-14-verification-report.md` |
| `docs/PUBLIC_RELEASE_PHASE_15_QUALITY_ASSESSMENT.md` | `docs/archive/release-15-quality-assessment.md` |
| `docs/PUBLIC_RELEASE_PHASE_16D_PAYMENT_AUDIT.md` | `docs/archive/release-16-payment-audit.md` |
| `docs/PUBLIC_RELEASE_PHASE_16_REMEDIATION_REPORT.md` | `docs/archive/release-16-remediation-report.md` |
| `docs/PUBLIC_RELEASE_PHASE_18_REMEDIATION_PLAN.md` | `docs/archive/release-18-remediation-plan.md` |
| `docs/PUBLIC_RELEASE_PHASE_19_REMEDIATION_REPORT.md` | `docs/archive/release-19-remediation-report.md` |
| `docs/PUBLIC_RELEASE_PHASE_20_LOCAL_FUNCTIONAL_VERIFICATION.md` | `docs/archive/release-20-functional-verification.md` |
| `docs/PUBLIC_RELEASE_PHASE_21_DOCUMENT_PAYMENT_VERIFICATION.md` | `docs/archive/release-21-document-payment-verification.md` |
| — (new) | `docs/FINAL_BUG_FIX_REPORT.md`, `docs/FINAL_FOLDER_STRUCTURE.md`, `docs/FINAL_PUBLIC_SECURITY_AUDIT.md`, `docs/FINAL_RELEASE_READINESS_REPORT.md` |

Archive reports were sanitized to replace machine-specific absolute paths with `<staging-directory>` / `<original-directory>` placeholders.

### 3.4 Root `scripts/`

| Old | New |
|---|---|
| `scripts/backend-integration-test.mjs` | `scripts/testing/backend-integration-test.mjs` |
| `scripts/editor-e2e.mjs` | `scripts/testing/editor-e2e.mjs` |
| `scripts/editor-revision-e2e.mjs` | `scripts/testing/editor-revision-e2e.mjs` |
| `scripts/marketplace-acceptance.mjs` | `scripts/testing/template-marketplace-acceptance.mjs` |
| `scripts/marketplace-ui-smoke.mjs` | `scripts/testing/template-marketplace-ui-smoke.mjs` |
| `scripts/owner-marketplace-integration.mjs` | `scripts/testing/template-marketplace-owner-integration.mjs` |
| `scripts/template-fidelity-test.mjs` | `scripts/testing/template-fidelity-test.mjs` |
| `scripts/phase1-acceptance.mjs` | `scripts/testing/core-acceptance.mjs` |
| `scripts/p1-probe-dom.mjs` | `scripts/testing/editor-dom-probe.mjs` |
| `scripts/phase5-behavior-check.mjs` | `scripts/testing/workflow-behavior-check.mjs` |
| `scripts/phase5-ui-smoke.mjs` | `scripts/testing/workflow-ui-smoke.mjs` |
| `scripts/make-admin.mjs` | `scripts/tools/make-admin.mjs` |
| `scripts/remove-starter-templates.mjs` | `scripts/tools/remove-starter-templates.mjs` |

Relative `require`/import paths inside the moved scripts were adjusted one level deeper (`../api` → `../../api`, `../web` → `../../web`). The default screenshot output of `workflow-ui-smoke.mjs` moved from `artifacts/phase5-ui` to `verification/remediation/workflow-ui-smoke` (overridable via `SMOKE_SHOTS_DIR`).

### 3.5 API scripts (`api/scripts/`)

| Old | New |
|---|---|
| `api/scripts/apply-phase2-schema.cjs` | `api/scripts/tests/apply-payments-schema.cjs` |
| `api/scripts/apply-phase3-schema.cjs` | `api/scripts/tests/apply-admin-rbac-schema.cjs` |
| `api/scripts/phase3-security-tests.cjs` | `api/scripts/tests/admin-rbac-security-tests.cjs` |
| `api/scripts/phase3-test-fixtures.cjs` | `api/scripts/tests/admin-rbac-test-fixtures.cjs` |
| `api/scripts/phase4-legal-search-tests.cjs` | `api/scripts/tests/legal-search-tests.cjs` |
| `api/scripts/phase5-workflow-tests.cjs` | `api/scripts/tests/simplified-workflow-tests.cjs` |
| `api/scripts/phase6-auth-tests.cjs` | `api/scripts/tests/auth-email-otp-tests.cjs` |
| `api/scripts/phase6-test-data-tests.cjs` | `api/scripts/tests/test-data-isolation-tests.cjs` |
| `api/scripts/cleanup-phase6-test-data.cjs` | `api/scripts/maintenance/cleanup-auth-test-data.cjs` |
| `api/scripts/seed-phase6-test-data.cjs` | `api/scripts/maintenance/seed-auth-test-data.cjs` |
| `api/scripts/bootstrap-admin.cjs` | `api/scripts/maintenance/bootstrap-admin.cjs` |
| `api/scripts/backfill-advocate-codes.cjs` | `api/scripts/maintenance/backfill-advocate-codes.cjs` |
| `api/scripts/check-restart-reminder.cjs` | `api/scripts/maintenance/check-restart-reminder.cjs` |
| `api/scripts/clean-restart-check.cjs` | `api/scripts/maintenance/clean-restart-check.cjs` |
| `api/scripts/seed-restart-reminder.cjs` | `api/scripts/maintenance/seed-restart-reminder.cjs` |

`api/package.json` scripts (`db:phase2`, `db:phase3`, `db:backfill-advocate-codes`, `admin:bootstrap`, `test:phase3:*`, `seed:phase6-test-data`, `cleanup:phase6-test-data`, `test:phase6`, `test:phase6:data`, `test`) now point at the new paths. `admin-rbac-security-tests.cjs` now loads `api/.env` from two levels up. Usage comments in the moved scripts were updated.

### 3.6 Web scripts and public assets

| Old | New |
|---|---|
| `web/scripts/phase3-ui-security-tests.mjs` | `web/scripts/ui-security-tests.mjs` |
| `web/scripts/check-cols-export.mjs` | `verification/baseline/editor-probes/check-cols-export.mjs` |
| `web/scripts/check-roundtrip.mjs` | `verification/baseline/editor-probes/check-roundtrip.mjs` |
| `web/scripts/colbreak-roundtrip.docx` | `verification/baseline/editor-probes/colbreak-roundtrip.docx` |
| `web/scripts/column-dom-dump.mjs` | `verification/baseline/editor-probes/column-dom-dump.mjs` |
| `web/scripts/make-probe-docx.mjs` | `verification/baseline/editor-probes/make-probe-docx.mjs` |
| `web/scripts/probe-column.docx` | `verification/baseline/editor-probes/probe-column.docx` |
| `web/scripts/selection-break.docx` | `verification/baseline/editor-probes/selection-break.docx` |
| `web/scripts/selection4-break.docx` | `verification/baseline/editor-probes/selection4-break.docx` |
| `web/scripts/superdoc-probe*.mjs` / `*-results.json` | `verification/baseline/editor-probes/superdoc-probe*.mjs` / `*-results.json` |
| `web/public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` | Removed (unused create-next-app starter assets; no references in source) |
| `web/README.md` (default create-next-app text) | Rewritten as a concise project-specific frontend README |
| `README.md` | Updated structure, setup, build/start, validation scripts and documentation sections |
| `.gitignore` | Added `verification/`, `docs/archive/`, `*.db-wal`, `*.db-shm`; kept all prior runtime/secret exclusions |

### 3.7 Updated references in code comments and config

| File | Change |
|---|---|
| `api/.env.example` | Deployment guide path → `docs/deployment/production-deployment.md` |
| `api/src/config/env.validation.ts` | Validation error hint path → `docs/deployment/production-deployment.md` |
| `web/src/components/documents/WordEditor.tsx` | Comment reference → `docs/integrations/superdoc.md` |
| `web/package.json` | Added `"license": "UNLICENSED"` to match repository proprietary status |
| `docs/deployment/production-deployment.md` | Admin bootstrap command points to `node scripts/maintenance/bootstrap-admin.cjs` (run from `api/`) |
| `docs/integrations/superdoc.md` | Probe script paths point to `verification/baseline/editor-probes/…` |
| `docs/integrations/razorpay.md` | Example key placeholders changed to `rzp_test_<your_test_key_id>` / `rzp_live_<your_live_key_id>` so scanners do not flag fake keys |
| `docs/archive/release-21-document-payment-verification.md` | Artifact, script and fixture paths updated; personal machine paths sanitized |
| `verification/baseline/editor-probes/check-cols-export.mjs` | Hard-coded machine path replaced with a relative `require` URL |
| `scripts/testing/core-acceptance.mjs`, `workflow-ui-smoke.mjs` and others | Usage comments updated to new paths |

---

## 4. Verification of Renames

- **Script syntax:** all 43 `.cjs`/`.mjs` files across `scripts/`, `web/scripts/`, `api/scripts/` and `verification/` passed `node --check`.
- **Stale reference scan:** full text scan of source, docs, config and scripts found **0** references to old doc paths (`docs/PRODUCTION-DEPLOYMENT.md`, `docs/razorpay-setup.md`, `docs/superdoc-capabilities.md`), old `artifacts/phase*`, old `web/scripts/superdoc*` / `make-probe*` paths, or phase-numbered test script paths.
- **`api/package.json`:** all script entries resolve to files that exist under the new `api/scripts/maintenance/` and `api/scripts/tests/` folders.
- **Documentation path integrity:** every relative markdown link in `README.md`, `web/README.md` and `docs/deployment/production-deployment.md` was checked against the new tree; broken links referenced during the audit were corrected (bootstrap command, SuperDoc probes, env example paths).
- **Application builds from the renamed root:** `api` (`npm run build`, SWC 103 files) and `web` (`npx tsc --noEmit`, `npm run build`) both succeeded from `Advocate Desk - Public Release`.
- **Runtime from the renamed root:** API (`http://localhost:3001/api/v1`) and web (`http://localhost:3000`) started successfully and the full regression suite in `verification/remediation/` passed.
- **Original directory:** untouched.

---

## 5. Final Directory Structure

Generated from the final root. `node_modules/`, `.next/`, `dist/` are standard build/dependency folders omitted for readability; runtime/private files are shown marked **(excluded)**. Deep `src/` subfolders are summarized.

```text
Advocate Desk - Public Release/
├── api/
│   ├── prisma/
│   │   ├── migrations/                    # 8 Prisma migrations + migration_lock.toml + README.md
│   │   ├── dev.db                         # Local SQLite runtime DB (excluded)
│   │   └── schema.prisma
│   ├── scripts/
│   │   ├── maintenance/                   # backfill, bootstrap-admin, reminder & test-data utilities
│   │   └── tests/                         # API security/workflow/auth/search test scripts
│   ├── src/                               # NestJS modules (admin, auth, documents, payments, …)
│   ├── uploads/                           # Local uploaded files (excluded, dummy test data only)
│   ├── .env                               # Local secrets/config (excluded)
│   ├── .env.example                       # Placeholders only
│   ├── .npmrc                             # legacy-peer-deps=true
│   ├── .swcrc
│   ├── nest-cli.json
│   ├── package.json / package-lock.json
│   ├── tsconfig.json / tsconfig.build.json
│   ├── dist/                              # Build output (excluded)
│   └── node_modules/                      # Dependencies (excluded)
├── web/
│   ├── public/brand/                      # advocate-desk-logo / mark / app icon SVGs
│   ├── scripts/ui-security-tests.mjs
│   ├── src/
│   │   ├── app/                           # Next.js App Router pages (admin, auth, dashboard, …)
│   │   ├── components/documents/          # WordEditor and document UI components
│   │   ├── lib/                           # api, razorpay, speech, store, translations, datetime
│   │   └── styles/                        # design-system.css, superdoc.css
│   ├── .env.example
│   ├── .env.local                         # Local public config (excluded)
│   ├── .gitignore
│   ├── eslint.config.mjs
│   ├── next.config.ts
│   ├── package.json / package-lock.json
│   ├── README.md
│   ├── tsconfig.json
│   ├── .next/                             # Production build output (excluded)
│   └── node_modules/                      # Dependencies (excluded)
├── docs/
│   ├── archive/                           # Historical release reports (excluded from public release)
│   │   ├── frontend-lint-audit.md
│   │   ├── pre-remediation-public-release-audit.md
│   │   └── release-12-report.md … release-21-document-payment-verification.md
│   ├── deployment/production-deployment.md
│   ├── integrations/razorpay.md
│   ├── integrations/superdoc.md
│   ├── FINAL_BUG_FIX_REPORT.md
│   ├── FINAL_FOLDER_STRUCTURE.md
│   ├── FINAL_PUBLIC_SECURITY_AUDIT.md
│   └── FINAL_RELEASE_READINESS_REPORT.md
├── scripts/
│   ├── testing/                           # 11 E2E / acceptance / integration / smoke scripts
│   └── tools/                             # make-admin.mjs, remove-starter-templates.mjs
├── verification/                          # Internal QA evidence (excluded from public release)
│   ├── baseline/                          # Phase 21 baseline scripts, traces, fixtures, screenshots, downloads, editor-probes
│   └── remediation/                       # Remediation script, fixtures, results, screenshots, exports
├── .gitignore
├── CONTRIBUTING.md
├── SECURITY.md
└── README.md
```

---

## 6. Files and Folders Excluded from the Public Release

Excluded via root `.gitignore` (files stay on disk for local runtime/evidence where needed):

- **Secrets & local env:** `.env`, `.env.*` (only `!.env.example` allowed), `api/.env`, `web/.env.local`.
- **Local runtime data:** `api/prisma/dev.db`, `*.db`, `*.db-journal`, `*.db-wal`, `*.db-shm`, `*.sqlite`, `*.sqlite3`, `api/uploads/`, `uploads/`.
- **Dependencies and build output:** `node_modules/`, `dist/`, `build/`, `.next/`, `out/`, `*.tsbuildinfo`.
- **Internal QA evidence and historical reports:** `verification/`, `docs/archive/`, `artifacts/` (folder removed).
- **Logs, backups, tool metadata:** `*.log`, `npm-debug.log*`, `*.bak`, `tmp-*`, `web/AGENTS.md`, `docs/PHASE*-COMPLETION-REPORT.md`, `docs/SECURITY-UPGRADE-OWNER-MARKETPLACE-REPORT.md`, OS/editor folders (`.DS_Store`, `Thumbs.db`, `.vscode/`, `.idea/`).

`web/.gitignore` additionally excludes `/node_modules`, `/.next/`, `/out/`, `.env*` (except `.env.example`), `*.tsbuildinfo`, `*.pem`, `/coverage`, `.vercel`.
