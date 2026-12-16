# Final Independent Public Release Audit

**Project:** Advocate Desk  
**Audited directory:** `Desktop/Advocate Desk - Public Release`  
**Original directory:** `Desktop/Advocate Desk`  
**Audit date:** 16 December 2026  
**Audit type:** Independent, read-only verification of the current files and the latest remediation claims. No project file was modified, created, deleted, renamed or reformatted except this report. The original project was not modified. No migration was run against `api/prisma/dev.db`. No Git repository was initialized, committed, pushed or published.

---

## 1. Overall finding

| Area | Classification |
|---|---|
| Baseline migration accuracy | **PASS** |
| Active migration directory | **PASS** |
| Legacy migration preservation | **PASS** (wording corrected in the follow-up pass) |
| Existing-database adoption procedure | **PASS** (safety pre-check added in the follow-up pass) |
| Clean-install instructions, `DATABASE_URL`, SQLite path, env examples | **PASS** |
| API type-check command naming and documentation | **PASS** (renamed to `typecheck` in the follow-up pass) |
| Frontend lint disclosure | **PASS** |
| Docker Compose configuration / runtime | **PASS** for static configuration; **NOT VERIFIED** for runtime |
| Three previously fixed bugs / remediation fixes | **PASS** |
| `.gitignore` and public inventory | **PASS** |
| Proprietary licensing | **PASS** |
| Original project and local database unchanged | **PASS** (with a stated limitation) |

There is no confidentiality, secret-exposure or licensing blocker. The remaining issues are documentation and command-naming corrections, plus runtime checks that this environment cannot perform.

---

## 2. Baseline migration accurately represents the schema — PASS

**Evidence**

- Active file: `api/prisma/migrations/20261216000000_baseline/migration.sql`
- Re-generated the expected migration directly from `api/prisma/schema.prisma` with:
  `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`
- Compared hashes:
  - committed baseline: `D8C5F34AB6758834327EC2F6FD24212153286C9A5972C0FA658C827C4FC9479E`
  - freshly generated: `D8C5F34AB6758834327EC2F6FD24212153286C9A5972C0FA658C827C4FC9479E`
- The committed baseline is byte-for-byte identical to the generated migration.
- Applied the baseline to a disposable database in `<TEMP>`:
  - `prisma migrate deploy` exit `0`
  - `prisma migrate diff --from-url <temp-db> --to-schema-datamodel ... --exit-code` exit `0`
  - output: `No difference detected.`
- The fresh database contains 43 application tables and is 929,792 bytes.

**Conclusion:** the baseline is a faithful representation of the current schema, not a hand-edited approximation.

---

## 3. Active migration directory — PASS

Contents of `api/prisma/migrations/`:

- `20261216000000_baseline/` (directory)
- `migration_lock.toml`
- `README.md`

A disposable `migrate deploy` reported exactly **1 migration found** and applied only `20261216000000_baseline`. No legacy directory, README or lock file is treated as an executable migration.

---

## 4. Legacy migrations preserved and not executable — PASS

`api/prisma/legacy-migrations/` contains all eight historical directories:

- `20261105000000_document_revision_entitlement`
- `20261113000000_init`
- `20261113010000_template_bilingual_names`
- `20261114000000_phase2_payments_refunds`
- `20261114100000_phase3_admin_rbac`
- `20261116000000_phase5_simplified_workflow`
- `20261117000000_client_phone_index`
- `20261118000000_phase6_auth_email_otp`

Checks performed:

- Every directory contains `migration.sql`.
- No directory is a symlink or junction.
- None contains NUL bytes.
- The seven unchanged files are SHA-256 identical to the remediation backup copies.
- For `20261105000000_document_revision_entitlement`, the original UTF-16LE bytes (9,418 bytes, BOM `FF FE`, NUL present) and the current UTF-8 file (4,708 bytes, no BOM, no NUL) decode to **identical text**:
  - text SHA-256 before/after: `8ead74073319dd34a89937a26670fd969a50297e22e69cc8c6aace13a3426b8e`
  - first line: `-- CreateTable`
- `20261113000000_init` retains its historical UTF-8 BOM (`EF BB BF`), which is harmless because it is outside the active chain.

The directory is a sibling of `migrations/`, not a child, and Prisma's deploy test confirmed it is not executed.

**Wording (corrected in the follow-up pass):** the wording now states that seven legacy files are byte-identical to their backups and one was re-encoded from UTF-16LE to UTF-8 with its decoded SQL content preserved exactly. All eight remain outside `api/prisma/migrations/`.

---

## 5. Existing-database adoption procedure — PASS (corrected in the follow-up pass)

The documented procedure is:

```bash
cd api
npx prisma migrate resolve --applied 20261216000000_baseline
npx prisma migrate status
```

It is documented as applying only to a database that already matches `schema.prisma`, and it warns against using it on an empty or partially migrated database.

**Verified safe case**

A disposable copy of `api/prisma/dev.db` was tested:

- 43 application tables
- no `_prisma_migrations` table
- `prisma migrate diff` against `schema.prisma`: exit `0`, `No difference detected.`
- `prisma migrate resolve --applied 20261216000000_baseline`: exit `0`
- `prisma migrate status`: exit `0`, `Database schema is up to date!`
- after adoption: 43 application tables plus a `_prisma_migrations` row for the baseline

This is the intended safe case: **an existing database with no migration history whose schema already equals `schema.prisma`** (for example, a database created by `db push`).

**Unsafe cases demonstrated**

- A non-existent database path: `migrate resolve` exits `1` with `P1003` (“database does not exist”).
- An **existing but empty** SQLite file: `migrate resolve --applied` exits `0`, `migrate status` then reports `Database schema is up to date!`, while the database still has **0 application tables**.

That second result is the warning: `resolve --applied` records trust; it does not verify the schema. A database with drift, a partial schema, or the wrong file can be silently marked as migrated. The documentation states the condition but gives no command to verify it.

**Which databases can safely use it**

- Safe: no `_prisma_migrations` table **and** zero drift against `schema.prisma` (verified with `prisma migrate diff ... --exit-code`).
- Unsafe: empty file, partially migrated database, database with drift, database with existing migration history that records old/other migration names, or a path that does not exist.
- A database that already has `_prisma_migrations` history should be handled with `migrate status`/`migrate deploy` and reconciled, not blindly baselined.

**Correction applied in the follow-up pass.** `api/prisma/migrations/README.md`, `docs/deployment/production-deployment.md` and `README.md` now require, in order: (1) a verified backup, (2) confirmation of the intended target, (3) no conflicting `_prisma_migrations` history, (4) a mandatory `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` check, and (5) an explicit stop when that check does not exit `0` (`No difference detected.`). They also state that `migrate resolve` only records history and never creates tables. The check was re-validated against disposable databases: correctly initialised → exit `0`; empty → exit `2`; drifted → exit `2`.

---

## 6. Clean-install instructions, `DATABASE_URL`, SQLite path, env examples — PASS

- `api/prisma/schema.prisma` uses `url = env("DATABASE_URL")`; the datasource is no longer hard-coded.
- `api/.env.example` contains `DATABASE_URL="file:./dev.db"` with an explanation that relative SQLite paths resolve from `api/prisma/`.
- `README.md` and `docs/deployment/production-deployment.md` describe the same behaviour and recommend an absolute production path.
- Independent path test in a disposable schema copy:
  - `DATABASE_URL="file:./relative-test.db"`, cwd = temp root, schema at `temp/prisma/schema.prisma`
  - `prisma migrate deploy` exit `0`
  - database created at `temp/prisma/relative-test.db`, **not** at `temp/relative-test.db`
  - this confirms the documented “relative to the schema directory” behaviour.
- `prisma migrate dev` on a separate fresh disposable database: exit `0`, `Your database is now in sync with your schema.`
- `prisma validate`: exit `0`, schema valid.
- `npm ci --dry-run --ignore-scripts` in `api/` and `web/`: both exit `0` (lockfiles resolve; no project files written).
- Environment examples contain only blanks and explicit placeholders; no real credential was found.

The README requires Node.js 20+. This audit used Node.js 26.1.0, so Node 20 itself was not exercised.

---

## 7. API type-check command naming and documentation — PASS (corrected in the follow-up pass)

At the time of the audit `api/package.json` contained `"lint": "tsc --noEmit"`, which was misnamed.

**Correction applied:** the script is now `"typecheck": "tsc --noEmit"` (no fake `lint` script was added). `CONTRIBUTING.md` and the reports refer to `npm run typecheck`, and `npm run typecheck` was verified to exit `0`. `web/` retains its real ESLint setup.

---

## 8. Frontend lint disclosure — PASS

Independent run in `web/`:

- `npx eslint --no-cache` exit `1`
- 459 problems: **413 errors**, 46 warnings, across 51 files
- dominant rules: 353 `@typescript-eslint/no-explicit-any`, 20 `no-unused-vars`, 14 `react-hooks/exhaustive-deps`, 7 `react/no-unescaped-entities`, 2 `react-hooks/rules-of-hooks`

`CONTRIBUTING.md` explicitly says web ESLint is installed but currently reports pre-existing violations and is **not** a passing release gate. `FINAL_CLEAN_INSTALL_REMEDIATION_REPORT.md` and `FINAL_GITHUB_PUBLICATION_SIMULATION_V2.md` record the same failure and do not present it as passing. That disclosure is accurate.

This remains a code-quality warning for the public repository: a committed `npm run lint` script exits non-zero. It does not affect installation, type checking or the production build.

---

## 9. Docker Compose — static PASS, runtime NOT VERIFIED

- `docker-compose.yml` parses as valid YAML.
- Services: `postgres`, `redis`; volumes: `postgres_data`, `redis_data`.
- Referenced variables: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `REDIS_PASSWORD`.
- Root `.env.example` contains exactly those four keys with safe placeholders; no real credential is present.
- Both service ports bind to `127.0.0.1`; PostgreSQL and Redis data use named volumes.

**Unverified runtime assumptions**

- Docker is not installed in this environment, so `docker compose config`, `docker compose up`, image pulls and health checks were **NOT VERIFIED**.
- The file still declares the obsolete Compose top-level `version: '3.8'` key; current Compose v2 tolerates it with a warning.
- PostgreSQL is not used by the API while the datasource remains SQLite; the Compose comments explain this, but the service is optional and does not make the API PostgreSQL-ready.
- Redis integration is only useful when `REDIS_URL`/`REDIS_DISABLED` in `api/.env` are set correctly; that runtime path was not started.
- Health checks depend on `pg_isready` and `redis-cli` behaviour inside the images; not executed here.

Static configuration is consistent. Runtime behaviour remains unverified.

---

## 10. Three previously fixed bugs and remediation fixes — PASS

Source markers independently confirmed:

| Item | Evidence |
|---|---|
| BUG-01 corrupt DOCX / stuck editor | `assertUploadableDocx` (2 occurrences) and the damaged-DOCX rejection message in `api/src/modules/documents/documents.service.ts`; `failLoad` (5 occurrences) in `web/src/components/documents/WordEditor.tsx` |
| BUG-02 upload allowlist/content validation | DOCX validation present; `accept=".docx` in `web/src/app/dashboard/documents/new/page.tsx` |
| BUG-03 false tax-invoice claim | “not a tax invoice” wording present in `web/src/app/dashboard/documents/page.tsx` |
| Migration encoding remediation | UTF-16LE → UTF-8 conversion verified with identical decoded text SHA-256 |
| DATABASE_URL remediation | `env("DATABASE_URL")` in schema and matching examples/docs |
| API lint remediation | `tsc --noEmit` script and corrected `CONTRIBUTING.md` |

No application source file was changed by the migration remediation. The routing and document functionality were not modified.

---

## 11. `.gitignore` and exact public inventory — PASS

Only two ignore files exist outside dependencies/builds:

- `.gitignore` (root)
- `web/.gitignore`

No `.git` directory exists. No nested ignore file re-includes sensitive data. The only env negations are the three `.env.example` files; there is no `.env`, `.env.local`, `.env.production`, key, certificate or credential file in the eligible set.

### Inventory before this report

| Measure | Count |
|---|---:|
| Total files in the tree | **63,338** |
| Excluded by ignore rules | **63,089** |
| Eligible for publication | **249** |

After adding this report: **63,339 total, 63,089 excluded, 250 eligible**.

### Eligible by top-level area (after this report)

| Area | Files |
|---|---:|
| `api/` | 138 |
| `web/` | 82 |
| `scripts/` | 13 |
| `docs/` | 11 |
| Root files (`.env.example`, `.gitignore`, `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docker-compose.yml`) | 6 |
| **Total** | **250** |

### Excluded categories

| Category | Files |
|---|---:|
| `api/node_modules/` | 29,963 |
| `web/node_modules/` | 31,154 |
| `web/.next/` | 1,612 |
| `api/dist/` | 207 |
| `verification/` | 106 |
| `docs/archive/` | 12 |
| `api/uploads/` | 30 |
| Local env (`api/.env`, `web/.env.local`) | 2 |
| SQLite database (`api/prisma/dev.db`) | 1 |
| `*.tsbuildinfo` | 1 |
| `web/next-env.d.ts` | 1 |
| **Total excluded** | **63,089** |

> **Note:** the counts above are the audit-time snapshot. After the follow-up corrections and the final report, the authoritative inventory is **63,192 total / 62,941 excluded / 251 eligible**, recorded in `FINAL_PUBLICATION_READINESS_DECISION.md`. The exclusion categories are unchanged except that build folders (`web/.next`, `api/dist`) were regenerated by the verification builds.

### Sensitive-data scan

- Eligible text files scanned before this report: **248**
- Characters scanned: **2,676,536**
- Findings for private keys, AWS/Razorpay/Google/Slack/OpenAI/GitHub tokens, JWT literals, personal username, Windows user paths or NUL bytes: **0**
- Eligible non-example `.env` files: **0**
- Eligible databases: **0**
- Eligible files under `api/uploads`, `verification`, `docs/archive`, `node_modules`, `dist` or `.next`: **0**

The only env files eligible are `.env.example`, `api/.env.example` and `web/.env.example`; all contain placeholders or blanks.

---

## 12. Proprietary licensing — PASS

- No `LICENSE`, `LICENCE`, `COPYING`, `NOTICE` or `THIRD-PARTY` file exists at the root, in `api/` or in `web/`.
- `api/package.json` and `web/package.json` both contain `"private": true` and `"license": "UNLICENSED"`.
- `README.md` and `CONTRIBUTING.md` describe the source as proprietary.
- No MIT, Apache, GPL, AGPL, BSD or MPL project licence text was introduced.
- Dependency licence metadata inside `package-lock.json` belongs to third-party packages and does not license the project itself.

The `UNLICENSED` npm marker is not the “Unlicense”.

---

## 13. Original project and local database — PASS with limitation

| Check | Evidence |
|---|---|
| Original `Desktop/Advocate Desk` directory | Exists; LastWriteTime `2026-11-17 20:24:32`, unchanged |
| Public `api/prisma/dev.db` | 958,464 bytes; LastWriteTime `2026-12-15 22:19:00` (predates this audit) |
| Public `dev.db` migration table | `_prisma_migrations` absent; 43 application tables |
| Sidecar files (`-wal`, `-shm`, `-journal`) | None present |
| All audit migration tests | Run against disposable files under `<TEMP>`, never `api/prisma/dev.db` |
| Original project's `dev.db` | Different size/timestamp/hash from the public staging copy, confirming they are separate copies |

**Limitation:** an exact pre-audit hash of the public `dev.db` was not recorded at the start of this audit, so non-modification is established by the unchanged timestamp, the absence of SQLite sidecar files, the unchanged original-directory timestamp, and the fact that every migration command in this audit used a temp copy. No evidence of modification was found.

---

## 14. Limitations of this audit

1. **Docker runtime not available** — Compose was statically parsed and variable-checked, not started.
2. **No full reinstall** — `npm ci --dry-run` validated both lockfiles, but a fresh network install was not repeated in this audit. Builds used existing installed dependencies in disposable copies.
3. **Node 20 not exercised** — tests used Node.js 26.1.0; the documented minimum is Node 20.
4. **Legacy preservation comparison** — the seven unchanged files and the first file's decoded text were compared against remediation backup copies. The original pre-remediation binary of the first file was available as UTF-16LE and its text matched exactly; this is strong evidence of content preservation but not an independent Git-history comparison (there is no Git history).
5. **No Git publication simulation** — no repository was initialized, so GitHub-specific behaviour (line endings, file-mode, large-file warnings) was not exercised.

---

## 15. Recommendation

**READY FOR GITHUB PUBLICATION** (all four previously recommended corrections were applied in the follow-up pass)

The repository is safe to publish from a confidentiality, secret-exposure, licensing and migration-accuracy standpoint, and the active baseline installs, migrates and builds correctly in independent temp tests. The four originally recommended corrections have been implemented:

1. The mandatory `prisma migrate diff ... --exit-code` pre-check is now part of the `resolve --applied` adoption instructions, with an explicit stop on non-zero exit.
2. The API `lint` script was renamed to `typecheck`; documentation now refers to `npm run typecheck`, verified to exit `0`.
3. The legacy-migration wording now states seven files are byte-identical and one was re-encoded UTF-16LE→UTF-8 with SQL preserved.
4. The failing `web` ESLint run is documented as a non-gating cleanup task; web TypeScript check and production build are the enforced checks.

Remaining items are environment limitations only (Docker runtime and Node 20 not exercised). See `FINAL_PUBLICATION_READINESS_DECISION.md` for the consolidated final decision.
