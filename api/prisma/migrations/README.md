# Migrations

The active migration chain contains a single **baseline** migration:

- `20261216000000_baseline/migration.sql` — generated from `schema.prisma` with
  `prisma migrate diff --from-empty --to-schema-datamodel`. It creates all
  tables, columns and indexes required by the current schema. A fresh database
  created with `npx prisma migrate deploy` has zero drift against
  `schema.prisma` (verified with `prisma migrate diff --exit-code`).

## Why a baseline?

The pre-publication history under `../legacy-migrations/` is retained for audit
purposes. Seven of the eight historical migrations are byte-identical to their
pre-remediation backups; the remaining one
(`20261105000000_document_revision_entitlement/migration.sql`) was converted from
UTF-16LE to UTF-8 with its decoded SQL content preserved exactly (same text,
same statements). None of the eight is part of the active migration chain. It
cannot be replayed on a fresh database because:
`20261113000000_init` is a partial squash that already creates objects the
older and newer incremental migrations try to create again (for example
`document_revisions`, `documents.paymentId` and
`platform_settings.advocateTemplateFee`). Running the old chain fails with
`P3018` on a clean database, while the baseline reproduces the same final
schema without duplicate statements. No old SQL was rewritten or deleted.

## Fresh database

```bash
cd api
npx prisma migrate deploy
npx prisma generate
```

## Existing database created with `db push` (baseline adoption)

`api/prisma/dev.db` predates the migration folder and has no
`_prisma_migrations` history. Adopting the baseline means telling Prisma that
the existing schema already equals the baseline.

> **Important:** `prisma migrate resolve --applied` only **records a row in
> `_prisma_migrations`**. It does **not** create tables, columns, indexes or any
> other schema object, and it does **not** verify that the database matches the
> schema. It must never be used to "fix" an empty or incomplete database.

Only proceed when **all** of the following are true:

1. You have taken a **verified backup** of the database file (copy it elsewhere
   and confirm the copy has the same size and opens).
2. You have confirmed the target is the **intended** existing database (check the
   resolved datasource path printed by Prisma).
3. `_prisma_migrations` does **not** already contain conflicting history (no
   failed rows, no other migration names).
4. The schema comparison in Step 2 reports **zero drift**.

### Step 1 — Confirm target and history

```bash
cd api
npx prisma migrate status
```

If it reports applied migrations other than the baseline, or any failed
migration, **stop** and reconcile the history. Do not baseline it.

### Step 2 — Verify zero schema drift (Prisma 5.22.0)

```bash
cd api
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code
```

- Exit code **0** with `No difference detected.` → the database already matches
  `schema.prisma`; continue to Step 3.
- Exit code **2** (differences detected) → **stop**. The database is empty,
  incomplete or divergent. Do not mark the baseline as applied; restore the
  backup, or create a fresh database with `npx prisma migrate deploy`.

### Step 3 — Record the baseline (history only)

Only after Step 2 reports zero drift:

```bash
cd api
npx prisma migrate resolve --applied 20261216000000_baseline
npx prisma migrate status
npx prisma generate
```

`resolve --applied` records `20261216000000_baseline` as applied and changes no
schema. If `migrate status` afterwards does not report
`Database schema is up to date!`, restore the backup and investigate.
