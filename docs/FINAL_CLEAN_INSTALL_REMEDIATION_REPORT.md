# Final Clean-Install Blocker Remediation Report

**Project:** Advocate Desk — Public Release staging copy  
**Directory:** `Desktop/Advocate Desk - Public Release`  
**Date:** 16 December 2026  
**Scope:** Resolve every blocking finding from `FINAL_GITHUB_PUBLICATION_SIMULATION.md` so a clean public export can install, configure its database, migrate and build.  
**Protection rules observed:** the original `Desktop/Advocate Desk` directory was not opened for writing; no Git repository was initialized, committed, pushed or published; no migration was run against `api/prisma/dev.db`; every modified file was backed up first; all database tests used disposable SQLite files in the OS temp directory.

---

## 1. Executive summary

Five defects prevented a clean public export from being installable. All five are resolved:

| # | Defect | Fix | Status |
|---|---|---|---|
| 1 | First migration SQL was UTF-16LE with a BOM and NUL bytes, so Prisma raised `P3015` and could not read it | Converted to UTF-8 without BOM; text content verified identical by SHA-256 | **FIXED** |
| 2 | `schema.prisma` hard-coded `url = "file:./dev.db"`, so the documented `DATABASE_URL` was ignored | Datasource now uses `env("DATABASE_URL")`; environment example and docs corrected | **FIXED** |
| 3 | `CONTRIBUTING.md` advertised `npm run lint` in `api/`, but ESLint was neither installed nor configured | API now exposes an honestly named `typecheck` script (`tsc --noEmit`); docs and broken package scripts corrected | **FIXED** |
| 4 | Docker Compose required root `.env` variables that were undocumented | Added root `.env.example`, documented every variable and the setup steps in `README.md` | **FIXED** |
| 5 | **Newly discovered during verification:** the historical migration chain could never run on a fresh database (`init` is a partial squash that duplicates objects re-created by older/newer migrations → `P3018`) | Historical migrations preserved for audit in `api/prisma/legacy-migrations/` (seven byte-identical; one re-encoded UTF-16LE→UTF-8 with SQL content preserved); active chain replaced by one schema-derived baseline migration | **FIXED** |

A clean export built from the eligible public file set now installs both applications, validates and generates Prisma, creates a fresh database with `migrate deploy`, reaches zero schema drift, builds both applications, passes the API type check and the web TypeScript check. The web ESLint command runs but reports pre-existing violations (413 errors, mostly `no-explicit-any`), which are now documented as a non-gating quality issue rather than advertised as a passing check. Details and exit codes are in §8.

---

## 2. Root causes

### 2.1 Migration encoding (`P3015`)

`api/prisma/migrations/20261105000000_document_revision_entitlement/migration.sql` began with the UTF-16LE BOM `FF FE` and contained NUL bytes. Prisma reads migration files as UTF-8 text; on a clean clone it reported:

> `Error: P3015 — Could not find the migration file at prisma\migrations\20261105000000_document_revision_entitlement\migration.sql.`

The file content was valid when decoded as UTF-16LE (`-- CreateTable … CREATE TABLE "document_revisions" …`), confirming encoding, not content, was the fault.

### 2.2 Hard-coded datasource URL

`schema.prisma` contained:

```prisma
datasource db {
  provider = "sqlite"
  url      = "file:./dev.db"
}
```

Prisma ignores `DATABASE_URL` when the schema does not use `env("DATABASE_URL")`. The README, `.env.example` and production guide told operators to set a variable that had no effect, and `env.validation.ts` required `DATABASE_URL` in production even though Prisma never read it.

### 2.3 Non-existent API lint command

`CONTRIBUTING.md` instructed contributors to run `npm run lint` in `api/`. `api/package.json` pointed at ESLint, but `api` had no ESLint dependency or config, so a clean install failed with `'eslint' is not recognized`. The API additionally referenced `prisma/seed.ts` and `test/jest-e2e.json`, neither of which exists.

### 2.4 Undocumented Compose environment

`docker-compose.yml` requires `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` and `REDIS_PASSWORD` from a repository-root `.env`, but no root template existed and the README did not explain the file.

### 2.5 Broken historical migration chain (`P3018`)

After fixing the encoding, `prisma migrate deploy` reached the first migration and failed with `P3018` / `no such table: documents`. Investigation showed the chain is internally inconsistent:

- `20261105000000_document_revision_entitlement` assumes the base tables exist, but sorts **before** `20261113000000_init`.
- `20261113000000_init` is a partial squash that already creates `document_revisions`, `documents.paymentId`, `documents.revisionLimit` and other later objects.
- `20261114000000_phase2_payments_refunds` then fails with `duplicate column name: advocateTemplateFee`, because `init` already added that column, while other phase-2 objects (`refund_requests`, `payment_audit_logs`, `app_counters`) are **not** in `init`.

No ordering of the eight files can succeed: the older migration needs the base tables, the base snapshot already contains part of the later changes, and the later additive migration re-adds them. This chain was only ever applied incrementally to a pre-existing `db push` database; it was never fresh-installable.

**Resolution chosen:** generate one baseline migration from the current `schema.prisma` and archive the eight historical files unchanged (except the UTF-8 conversion of the damaged one) in `api/prisma/legacy-migrations/`. Replaying old SQL on a fresh database is impossible without rewriting it, which the task forbids; archiving preserves every historical statement while giving clean installs a schema that matches the model exactly.

---

## 3. Exact files changed

All modified files were copied to `%TEMP%\ad-remediation-backup\` before editing.

| File | Change |
|---|---|
| `api/prisma/migrations/20261105000000_document_revision_entitlement/migration.sql` | Converted UTF-16LE + BOM + NUL → UTF-8 without BOM; SQL text unchanged; then moved (unchanged) to `api/prisma/legacy-migrations/` |
| `api/prisma/schema.prisma` | `url = "file:./dev.db"` → `url = env("DATABASE_URL")` plus explanatory comments |
| `api/.env.example` | `DATABASE_URL="file:./prisma/dev.db"` → `"file:./dev.db"`; documents that relative paths resolve from `api/prisma/` |
| `api/.env` (local, git-ignored, never published) | Appended the non-secret default `DATABASE_URL="file:./dev.db"` so the existing local workflow keeps working |
| `api/package.json` | `lint` → `typecheck` (`tsc --noEmit`); removed broken `format`, `test:watch`, `test:cov`, `test:e2e` and `prisma:seed` scripts whose binaries/files do not exist |
| `api/prisma/migrations/README.md` | Rewritten to document the baseline, the legacy archive, fresh installs and adopting an existing `db push` database |
| `api/prisma/migrations/20261216000000_baseline/migration.sql` | **New** — generated from `schema.prisma` (`prisma migrate diff --from-empty`), 42,264 bytes, 43 tables |
| `api/prisma/legacy-migrations/` (8 directories) | **Moved** historical migrations; seven byte-identical to their backups, one re-encoded UTF-16LE→UTF-8 with SQL content unchanged |
| `CONTRIBUTING.md` | Replaced the false API lint claim with the checks that actually exist (`npm run typecheck`); documented the absence of an API unit-test runner |
| `README.md` | Corrected `DATABASE_URL` semantics and added a complete Docker Compose setup section |
| `docker-compose.yml` | Comments now point to the root `.env.example` (no SQL or credential changes) |
| `docs/deployment/production-deployment.md` | Corrected `DATABASE_URL`/Prisma behaviour, baseline migration guidance and existing-database adoption steps |
| `.env.example` (root) | **New** — documented Compose variables with safe placeholders |

No application source file (`api/src/**`, `web/src/**`), route, component or document feature was modified.

---

## 4. Before/after encoding verification (Phase 1)

The conversion decoded the original bytes as UTF-16LE after the BOM, then wrote the same characters as UTF-8 without a BOM.

| Measure | Before | After |
|---|---|---|
| File size | 9,418 bytes | 4,708 bytes |
| BOM | `FF FE` (UTF-16LE) | none |
| NUL bytes | present | none |
| Decoded characters | 4,708 | 4,708 |
| Lines | 85 | 85 |
| SHA-256 of decoded text | `8ead74073319dd34a89937a26670fd969a50297e22e69cc8c6aace13a3426b8e` | `8ead74073319dd34a89937a26670fd969a50297e22e69cc8c6aace13a3426b8e` |
| `CREATE TABLE` | 2 | 2 |
| `CREATE [UNIQUE] INDEX` | 11 | 11 |
| `ALTER TABLE` | 1 | 1 |
| `INSERT INTO` | 1 | 1 |
| `FOREIGN KEY` | 7 | 7 |
| `DEFAULT` | 12 | 12 |
| Semicolons | 20 | 20 |

The decoded text is byte-for-byte identical (same SHA-256), so every statement, identifier, constraint and default is preserved. The file was verified to contain no NUL bytes after conversion.

### Other migrations

| Migration | Encoding before archiving |
|---|---|
| `20261113000000_init` | UTF-8 **with BOM** (`EF BB BF`), no NUL |
| `20261113010000_template_bilingual_names` | UTF-8, no BOM, no NUL |
| `20261114000000_phase2_payments_refunds` | UTF-8, no BOM, no NUL |
| `20261114100000_phase3_admin_rbac` | UTF-8, no BOM, no NUL |
| `20261116000000_phase5_simplified_workflow` | UTF-8, no BOM, no NUL |
| `20261117000000_client_phone_index` | UTF-8, no BOM, no NUL |
| `20261118000000_phase6_auth_email_otp` | UTF-8, no BOM, no NUL |

All eight historical files are now under `api/prisma/legacy-migrations/`. Seven are byte-identical to their pre-remediation backups; the eighth (`20261105000000_document_revision_entitlement`) was re-encoded from UTF-16LE to UTF-8 with its decoded SQL text preserved exactly (same SHA-256 of the decoded text). The `init` BOM remains as historical evidence. The **active** baseline is UTF-8 without BOM and contains no NUL bytes.

---

## 5. Database configuration changes (Phase 2)

**`api/prisma/schema.prisma`**

```prisma
datasource db {
  provider = "sqlite"
  // SQLite relative paths are resolved from this schema file's directory
  // (api/prisma), so the default below points at api/prisma/dev.db.
  // Set DATABASE_URL to override (e.g. file:/data/advocate.db on a mounted disk).
  url      = env("DATABASE_URL")
}
```

**`api/.env.example`** now uses the correct schema-relative value:

```env
DATABASE_URL="file:./dev.db"
```

with a comment stating that relative paths resolve from `api/prisma/` and that production should use an absolute path such as `file:/data/advocate.db`.

**Documentation:** `README.md` and `docs/deployment/production-deployment.md` now state that `DATABASE_URL` is read by Prisma through `env("DATABASE_URL")`, that relative SQLite paths resolve from `api/prisma/`, and that changing `DATABASE_URL` genuinely changes the database file. The production guide no longer suggests an ineffective variable.

**Local continuity:** `api/.env` had no `DATABASE_URL`. Because that file is git-ignored and was backed up first, the non-secret default was appended so the existing local development database path is unchanged and no local secret was read, printed or altered. `api/prisma/dev.db` was not opened for writing and retains its original size (958,464 bytes) and timestamp (`2026-12-15 22:19:00`).

No real database credential appears in any published file.

---

## 6. API type-check and script accuracy (Phase 3)

Chosen solution: **document and enforce the checks that genuinely exist**, rather than adding a new lint toolchain to a proprietary project during release remediation.

- `api/package.json`: `"typecheck": "tsc --noEmit"` (renamed from the misleading `lint`).
- Removed scripts that referenced missing tooling/files: `format` (Prettier absent), `test:watch`, `test:cov`, `test:e2e` (Jest and `test/jest-e2e.json` absent), `prisma:seed` (`prisma/seed.ts` absent).
- `CONTRIBUTING.md` now says:
  - `api/`: `npm run typecheck` (TypeScript type check) and `npm run build`.
  - `web/`: `npx tsc --noEmit` and `npm run build`.
  - The API has no unit-test runner; integration scripts live under `api/scripts/tests/` and `scripts/testing/`.
  - `web` ESLint is installed and runnable, but the existing codebase reports pre-existing violations and is explicitly **not** presented as a passing release gate until they are cleaned up.

`npm run typecheck` in `api/` exits `0`. In `web/`, `npm run lint` executes ESLint 9 correctly but exits `1` with 459 problems (413 errors, 46 warnings) across 51 files, dominated by 353 `@typescript-eslint/no-explicit-any`, 20 `no-unused-vars`, 14 `react-hooks/exhaustive-deps`, 7 `react/no-unescaped-entities` and 2 `react-hooks/rules-of-hooks`. These are pre-existing source-quality findings, not install or build failures; fixing them would require broad application-code changes outside this remediation's scope and was deliberately not attempted. Web TypeScript checking and the production build are the enforced checks; documentation states this honestly instead of advertising a green lint run.

---

## 7. Docker Compose setup (Phase 4)

Added repository-root `.env.example` (git-ignored when copied to `.env`) with exactly the four variables the Compose file consumes:

| Variable | Purpose | Safe placeholder |
|---|---|---|
| `POSTGRES_USER` | PostgreSQL container superuser and owner | `advocatedesk` |
| `POSTGRES_PASSWORD` | PostgreSQL password (required interpolation) | `change_me_to_a_long_random_password` |
| `POSTGRES_DB` | Database created at first start | `advocatedesk` |
| `REDIS_PASSWORD` | Redis `requirepass` value | `change_me_to_a_long_random_password` |

`README.md` now explains that Compose reads the **root** `.env` (not `api/.env`), how to copy the template, what each variable does, how to start and inspect the services, and how to point `REDIS_URL` at the container. Both services still bind to `127.0.0.1`, and no literal credential is present in `docker-compose.yml`.

Because Docker is not installed in this environment, `docker compose config` could not be executed. The file was instead parsed as YAML and cross-checked: both services and both volumes parse, the referenced variables are exactly the four documented keys, and no key is missing from `.env.example`.

---

## 8. Clean-export verification (Phase 5)

A fresh simulation directory was created from **only** the eligible public files (enumerated with the same Git-compatible ignore matching used for the publication audit), with `api/.env`, `web/.env.local` and the root `.env` created from the included examples. `node_modules`, `.next`, `dist`, `.env` sources, `dev.db`, uploads, `verification/` and `docs/archive/` were confirmed absent before installation.

Environment: Node.js **v26.1.0**, npm bundled with it, Prisma **5.22.0**, Windows. The README requires Node 20+; Node 26 is within that range but is not the minimum version.

| # | Step | Command | Exit | Result |
|---|---|---|---|---|
| 1 | API install | `api/`: `npm ci --prefer-offline --no-audit --no-fund` | **0** | 788 packages |
| 2 | Web install | `web/`: `npm ci --prefer-offline --no-audit --no-fund` | **0** | 409 packages |
| 3 | Prisma validate | `api/`: `npx prisma validate` | **0** | Schema valid |
| 4 | Prisma generate | `api/`: `npx prisma generate` | **0** | Client 5.22.0 generated |
| 5 | Fresh DB migration | `api/`: `DATABASE_URL=file:<temp>/ad-final-migration-test.db` `npx prisma migrate deploy` | **0** | Baseline applied; database created |
| 5a | Drift check | `npx prisma migrate diff --from-url <temp-db> --to-schema-datamodel prisma/schema.prisma --exit-code` | **0** | `No difference detected` |
| 5b | Documented dev migration | `api/`: fresh temp DB, `npx prisma migrate dev --skip-generate` | **0** | Baseline applied; `Your database is now in sync with your schema.` |
| 6 | API production build | `api/`: `npm run build` | **0** | SWC/Nest build completed |
| 7 | Web TypeScript check | `web/`: `npx tsc --noEmit` | **0** | No diagnostics |
| 8 | Web production build | `web/`: `npm run build` | **0** | Next.js production build completed |
| 9a | API documented type-check | `api/`: `npm run typecheck` | **0** | `tsc --noEmit` |
| 9b | Web ESLint (not a gate) | `web/`: `npm run lint` | **1** | ESLint ran; 413 pre-existing errors / 46 warnings, documented in §6 |
| 10 | Compose configuration | YAML parse + variable cross-check (Docker runtime unavailable) | **0** | 2 services, 2 volumes, all 4 variables documented |

**Database isolation:** the migration used only `%TEMP%\ad-final-migration-test.db`. `api/prisma/dev.db` was never referenced by a migration command, and the clean clone contained no `dev.db`. The test database retained migration history and all 43 tables.

---

## 9. Regression check (Phase 6)

- **Application source untouched:** no file under `api/src/**` or `web/src/**` was edited during this remediation.
- **BUG-01 (corrupt DOCX / stuck editor)** remains fixed: `assertUploadableDocx` and the damaged-file rejection message exist in `api/src/modules/documents/documents.service.ts`; `failLoad` appears five times in `web/src/components/documents/WordEditor.tsx`.
- **BUG-02 (upload allowlist/content validation)** remains fixed: server-side DOCX validation is present, and `web/src/app/dashboard/documents/new/page.tsx` still restricts selection to `.docx`.
- **BUG-03 (false tax-invoice claim)** remains fixed: the documents page still contains the “not a tax invoice” wording.
- **Routes and document functionality:** unchanged, because no application source, route or component file was modified. The only runtime-affecting change is the Prisma datasource URL, now driven by the documented variable with the same default path.
- **Secrets/local data:** the eligible public set was rescanned (see the V2 simulation report); no secret, personal username, Windows user path or non-example `.env` file entered the set.
- **Original directory:** `Desktop/Advocate Desk` still exists and its LastWriteTime is unchanged at `2026-11-17 20:24:32`.
- **Git:** no `.git` directory exists and none was created.

---

## 10. Remaining warnings

1. **Historical migration archive:** `api/prisma/legacy-migrations/` is published for transparency but is not applied (seven files byte-identical to their backups; one re-encoded UTF-16LE→UTF-8 with SQL preserved). Existing `db push` databases must be backed up and adopted with `npx prisma migrate resolve --applied 20261216000000_baseline` **only after** the documented `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` check reports zero differences. `resolve` records history only and never creates tables; running the old files on a fresh database still fails by design.
2. **Migration checksum:** the corrected first migration differs from the old UTF-16 bytes, so any database that had already recorded it under the old name would report a modified migration. No such database exists here (`dev.db` has no `_prisma_migrations` table), and the file now lives outside the active chain.
3. **Node version (NOT VERIFIED for 20):** verification used Node 26.1.0; no Node 20 or version manager is installed in this environment, so the minimum documented version was not separately exercised.
4. **Docker runtime (NOT VERIFIED):** `docker`/`docker-compose` are not installed. Compose was YAML-parsed and its four variables cross-checked against `.env.example`; the containers were not started. PostgreSQL is optional because the API uses SQLite.
5. **`web/next-env.d.ts`:** still git-ignored by `web/.gitignore`; `tsc --noEmit` passed before and after Next generated it.
6. **No root `package.json`:** all commands remain scoped to `api/` and `web/`, as documented.
7. **Web ESLint violations:** `web npm run lint` exits `1` with 413 pre-existing errors (mostly explicit `any`) across 51 files. This does not affect installation, type checking or production builds, and `CONTRIBUTING.md` documents it as a non-gating cleanup task rather than a passing gate. It should be scheduled as a separate code-quality task.

---

## 11. Final recommendation

**READY FOR GITHUB PUBLICATION.**

Every previously blocking clean-install failure is resolved: the public export installs both applications, validates and generates Prisma, creates a fresh database through `migrate deploy` with zero drift, builds the API and web app, and passes the API and web TypeScript checks. The follow-up corrections from the independent audit were also applied: the existing-database adoption procedure now has a mandatory zero-drift gate, the API script is honestly named `typecheck`, the legacy-migration wording is precise, and the failing web ESLint run is documented as a non-gating cleanup task. The only remaining items are environment limitations (Docker runtime and Node 20 not exercised) and pre-existing frontend code style; they are documented rather than hidden. The consolidated decision is in `FINAL_PUBLICATION_READINESS_DECISION.md`.

No Git repository was initialized and nothing was committed, pushed or published.
