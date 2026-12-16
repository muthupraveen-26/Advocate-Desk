# Advocate Desk

Advocate Desk is a full-stack legal practice management platform designed for advocates and law practices to manage cases, clients, legal documents, calendars, tasks, and document templates in one place.

> **Project Status:** Active development. Source code is proprietary (`"private": true` / `"license": "UNLICENSED"`).

---

## Problems Addressed

- Centralizes case records, client details, and hearing schedules instead of scattering them across spreadsheets and folders.
- Streamlines legal document drafting and template management with DOCX support.
- Provides role-based access for advocates, staff, and administrators.

---

## Implemented Features

- **Authentication & Access Control:** JWT authentication, password policies, and admin TOTP/RBAC (`api/src/modules/auth`, `api/src/modules/admin`).
- **Case & Client Management:** Case tracking, client directory, and dashboard views (`web/src/app/dashboard/cases`, `web/src/app/dashboard/clients`).
- **Document & Template Engine:** DOCX template rendering (`docxtemplater`, `mammoth`) and rich document editing (`superdoc`) (`api/src/modules/documents`, `web/src/components/documents/WordEditor.tsx`).
- **Document Payments:** Razorpay integration for document/marketplace payments (`api/src/modules/documents/document-payments.service.ts`, `web/src/lib/razorpay.ts`).
- **Calendar, Tasks & Notifications:** Hearing/event scheduling, task tracking, and email notifications (`nodemailer`).
- **Legal Library, Search & Speech:** Legal library module, global search, and speech-to-text helpers.

---

## Technology Stack

- **Backend (`api/`):** NestJS 10, TypeScript, Prisma ORM, PostgreSQL / SQLite (dev), Bull/Redis, Nodemailer, Razorpay, `docxtemplater`.
- **Frontend (`web/`):** Next.js 16, React 19, TypeScript, TanStack Query, Zustand, Axios, SuperDoc.
- **Infrastructure:** Docker Compose (`docker-compose.yml`).

---

## Project Structure

```text
advocate-desk/
├── api/                 # NestJS backend API, Prisma schema/migrations, maintenance & test scripts
├── web/                 # Next.js frontend application
├── docs/
│   ├── deployment/      # Production deployment guide
│   ├── integrations/    # Razorpay and SuperDoc integration guides
│   ├── archive/         # Historical internal release reports (excluded from public release)
│   └── FINAL_*.md       # Final remediation, folder, security and readiness reports
├── scripts/
│   ├── testing/         # Integration, end-to-end and acceptance test scripts
│   └── tools/           # Local administration utilities
├── verification/        # Internal QA evidence: fixtures, scripts, results, screenshots (excluded from public release)
├── docker-compose.yml   # Local container orchestration
├── .gitignore
├── README.md
├── CONTRIBUTING.md
└── SECURITY.md
```

---

## Installation & Local Development

### Prerequisites
- Node.js 20+ and npm
- SQLite (default local Prisma datasource; no database server required for development)
- PostgreSQL and Redis only if you use the optional `docker-compose.yml` services or migrate the datasource for production (Redis rate limiting can be disabled in development with `REDIS_DISABLED=true`)

### 1. Environment Configuration
Copy the example environment files and fill in your own local values (never commit `.env` or `.env.local`). On Windows, use `copy` instead of `cp`:

```bash
cp api/.env.example api/.env
cp web/.env.example web/.env.local
```

At minimum set `DATABASE_URL`, `JWT_SECRET` and `JWT_REFRESH_SECRET` in `api/.env` (generate secrets with `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`). `web/.env.local` only needs `NEXT_PUBLIC_API_URL=http://localhost:3001`. Razorpay, SMTP, Firebase and S3 values are optional for local development; leave them empty unless needed.

`DATABASE_URL` controls the Prisma datasource. For SQLite the path in `DATABASE_URL` is resolved relative to `api/prisma/schema.prisma`, so the default `DATABASE_URL="file:./dev.db"` creates `api/prisma/dev.db`. Use an absolute path such as `file:/data/advocate.db` in production.

### 2. Backend (`api/`)

```bash
cd api
npm install
npx prisma generate
npx prisma migrate dev
npm run start:dev
```

The API listens on `http://localhost:3001` with routes under `/api/v1`. `npx prisma migrate dev` creates a fresh local SQLite database and applies the migrations in `api/prisma/migrations`. If you already have a local database without Prisma migration history, **do not** run `prisma migrate resolve --applied` blindly: it only records migration history and never creates tables. Back it up, run the zero-drift check documented in [`api/prisma/migrations/README.md`](./api/prisma/migrations/README.md), and only adopt the baseline if that check reports no differences.

### 3. Frontend (`web/`)

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000`. Register an advocate account from `/auth/register` to sign in.

---

## Optional Docker Compose Services

`docker-compose.yml` starts a local PostgreSQL 16 instance and a Redis 7 instance with passwords. The API keeps using its SQLite datasource by default; PostgreSQL is only needed if you deliberately migrate the datasource, while Redis enables the distributed rate limiter. Docker Compose reads its variables from the **repository-root** `.env` file (not `api/.env`).

1. Copy the root template and replace both placeholders with strong, unique values:

   ```bash
   cp .env.example .env
   ```

   | Root `.env` variable | Purpose | Safe placeholder |
   |---|---|---|
   | `POSTGRES_USER` | PostgreSQL superuser/database owner created by the container | `advocatedesk` |
   | `POSTGRES_PASSWORD` | PostgreSQL password; required by the compose file | `change_me_to_a_long_random_password` |
   | `POSTGRES_DB` | Database created at first start | `advocatedesk` |
   | `REDIS_PASSWORD` | Redis `requirepass` value; also part of `REDIS_URL` | `change_me_to_a_long_random_password` |

2. Start the services and check their health:

   ```bash
   docker compose up -d
   docker compose ps
   ```

3. To use the Redis container, point the API at it in `api/.env`, for example
   `REDIS_URL=redis://:<the-same-REDIS_PASSWORD>@127.0.0.1:6379` and
   `REDIS_DISABLED=false`.

Both services bind only to `127.0.0.1`, and the root `.env` is git-ignored. Do not put real credentials in `.env.example`.

---

## Build & Production Start

- **Backend:** `cd api && npm run build && npm run start:prod`
- **Frontend:** `cd web && npm run build && npm run start`

See [docs/deployment/production-deployment.md](./docs/deployment/production-deployment.md) for environment variables, HTTPS/proxy, database, Razorpay, SMTP and administrator bootstrap requirements.

---

## Validation Scripts

- `api/scripts/tests/` — API integration and security test scripts (run from `api/`).
- `scripts/testing/` — end-to-end, acceptance and regression scripts (run from the repository root with both servers running).
- `web/scripts/` — UI security test script.
- `npm run admin:bootstrap`, `npm run db:backfill-advocate-codes` and other maintenance commands live in `api/package.json` and `api/scripts/maintenance/`.

---

## Documentation

- [Deployment guide](./docs/deployment/production-deployment.md)
- [Razorpay integration](./docs/integrations/razorpay.md)
- [SuperDoc editor capabilities](./docs/integrations/superdoc.md)
- [Security policy](./SECURITY.md)
- [Contributing](./CONTRIBUTING.md)

---

## Security Considerations

- Never commit `.env`, `.env.local`, `*.db`, or `api/uploads/` to version control.
- Use `RAZORPAY_MODE=test` with `rzp_test_` keys in non-production environments.
- See [SECURITY.md](./SECURITY.md) for vulnerability reporting guidelines.
