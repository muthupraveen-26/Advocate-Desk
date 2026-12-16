# ADVOCATE DESK — PRODUCTION DEPLOYMENT & EXTERNAL CONFIGURATION

This document describes the production configuration for the **existing**
Advocate Desk codebase (NestJS API in `api/`, Next.js web app in `web/`). It does
not change the application architecture.

> **Detected environment when this configuration was prepared**
> - Windows development machine, no git repository, no Docker runtime, no local
>   Redis server, no SMTP credentials, no live Razorpay keys.
> - No hosting-platform configuration (Vercel/Render/Railway/Fly/nginx) was
>   present in the repository.
> - The sections below give exact steps for the platforms most commonly used
>   with this stack. Choose one API host, one web host and one managed Redis.

---

## 1. Architecture and production URLs

| Piece | Existing implementation | Production URL pattern |
|---|---|---|
| Web app | Next.js 16 (`web/`) | `https://app.example.com` |
| API | NestJS 10 (`api/`), global prefix `/api/v1` | `https://api.example.com/api/v1` |
| Razorpay webhook | `POST /api/v1/document-payments/webhook` | `https://api.example.com/api/v1/document-payments/webhook` |
| Admin health | `GET /api/v1/admin/system/health` (admin JWT only) | not public |
| Document storage | Local disk by default | persistent volume mounted at `api/uploads` |

**Exact Razorpay webhook URL to configure in the dashboard:**

```
https://<YOUR-API-HOST>/api/v1/document-payments/webhook
```

Subscribe to at least:

- `payment.captured`
- `payment.failed`
- `order.paid`

Recommended additional events: `payment.authorized`, `refund.created`,
`payment.refunded`.

---

## 2. Environment variables

All server secrets belong in the API host's encrypted environment/secret
manager. The web app only receives `NEXT_PUBLIC_*` values.

### API (`api/.env` locally, host secret manager in production)

| Variable | Required in production | Purpose |
|---|---|---|
| `NODE_ENV` | Yes (`production`) | Enables HTTPS enforcement and fail-fast validation |
| `PORT` | No (default 3001) | API listen port |
| `FRONTEND_URL` | Yes, HTTPS | Password-reset links + CORS |
| `CORS_ORIGINS` | Optional | Extra allowed browser origins (comma-separated) |
| `TRUST_PROXY` | Recommended `1` | Correct client IP/HTTPS detection behind a proxy |
| `DATABASE_URL` | Yes | Prisma datasource URL: SQLite file (relative to `api/prisma/` or absolute) or a migrated PostgreSQL URL |
| `JWT_SECRET` | Yes (64+ random chars) | Access-token signing |
| `JWT_REFRESH_SECRET` | Yes (different 64+ chars) | Refresh-token signing |
| `REDIS_URL` | **Yes** | Distributed rate limiting; use `rediss://` when offered |
| `SMTP_HOST` | **Yes** | Transactional email |
| `SMTP_PORT` | **Yes** | Usually `587` (STARTTLS) or `465` (TLS) |
| `SMTP_USER` | **Yes** | SMTP username |
| `SMTP_PASSWORD` | **Yes** | SMTP password / API key |
| `SMTP_FROM_EMAIL` | **Yes** | Verified sender address |
| `SMTP_FROM_NAME` | Optional | Sender display name |
| `SMTP_ALLOW_UNAUTHENTICATED` | Optional | Only for a trusted relay with no SMTP auth; otherwise credentials are required |
| `RAZORPAY_MODE` | **Yes (`live`)** | Production startup rejects `test` |
| `RAZORPAY_KEY_ID` | **Yes (`rzp_live_...`)** | Public checkout key |
| `RAZORPAY_KEY_SECRET` | **Yes** | Server-side signature/API verification |
| `RAZORPAY_WEBHOOK_SECRET` | **Yes** | Webhook HMAC verification |
| `ADMIN_EMAILS` | Ignored | **Deprecated.** No longer an authorization source; safe to remove |
| `ADMIN_BOOTSTRAP_DISABLED` | Recommended `true` after bootstrap | Hard-disables the one-time CLI bootstrap |
| `ADMIN_BOOTSTRAP_CONFIRM` | Only during bootstrap (`CONFIRM`) | Explicit confirmation for the one-time bootstrap |
| `STORAGE_TYPE` | `local` | Only local storage is implemented in this build |
| `LOCAL_UPLOAD_DIR` | Yes | Persistent volume path (e.g. `/data/uploads`) |
| `SPEECH_PROVIDER` | `browser-web-speech` | Browser dictation; requires HTTPS |

Generate JWT secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### Web (`web/.env.local` locally, host environment in production)

| Variable | Production value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://api.example.com` (the code appends `/api/v1`) |
| `NEXT_PUBLIC_APP_NAME` | `Advocate Desk` |
| `NEXT_PUBLIC_APP_VERSION` | release version |

Never put Razorpay secrets, SMTP passwords, Redis URLs or JWT secrets in any
`NEXT_PUBLIC_*` variable.

---

## 3. Razorpay LIVE configuration

1. Complete Razorpay KYC so **Live mode** is available.
2. Razorpay Dashboard → switch to **Live** → Settings → API Keys → Generate Live
   Key. Copy:
   - `RAZORPAY_KEY_ID` = `rzp_live_...`
   - `RAZORPAY_KEY_SECRET` (shown once)
3. Set `RAZORPAY_MODE=live` and both values in the API host secrets.
4. Razorpay Dashboard → Settings → Webhooks → Add new webhook:
   - URL: `https://<YOUR-API-HOST>/api/v1/document-payments/webhook`
   - Secret: generate a long random value; store it as
     `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `order.paid` (plus the
     refund/authorization events if desired)
5. Redeploy the API. Startup validation will refuse to boot if the mode/key
   pair is inconsistent.
6. Sign in to the Admin Portal → **System Health**:
   - **Razorpay Live** must show `Configured`
   - **Razorpay Webhooks** becomes `Verified` only after Razorpay delivers a
     signature-valid event (not merely because a secret exists)
7. Make one real low-value live payment only when the owner is ready. The
   backend verifies the signature and fetches the payment from Razorpay; the
   frontend success callback never unlocks a document by itself.

**Payments are only marked successful by:**

- server-side HMAC signature verification **plus** a Razorpay API fetch
  confirming `status=captured` and matching order/amount/currency, or
- a signature-verified `payment.captured` / `order.paid` webhook with matching
  amount/currency/order.

Webhook deliveries are de-duplicated by `X-Razorpay-Event-Id` at the database
level (including a race-safe unique-constraint path). Delayed events reconcile
correctly, and a scheduled job reconciles open orders every 10 minutes.

---

## 4. First SUPER_ADMIN bootstrap

`ADMIN_EMAILS` is **deprecated and ignored**. Administrator access is verified
from the database role and named permissions on every request (`AdminGuard`
re-reads the role and session version), so editing an email address can never
promote an account.

From the `api/` directory, on the production server/console (never through a
browser or a public endpoint):

```bash
cd api
ADMIN_EMAIL="owner@example.com" \
ADMIN_NAME="Owner Name" \
ADMIN_PASSWORD='Use-A-Strong-Passw0rd!2026' \
ADMIN_BOOTSTRAP_CONFIRM=CONFIRM \
node scripts/maintenance/bootstrap-admin.cjs
```

- The run is refused unless `ADMIN_BOOTSTRAP_CONFIRM=CONFIRM`.
- If the account already exists, it is promoted to `SUPER_ADMIN` (password is
  only changed when `ADMIN_PASSWORD` is supplied).
- If no account exists, it is created with a bcrypt (12 rounds) hash.
- The action is written to `AuditLog` and `SecurityEvent`
  (`ADMIN_BOOTSTRAP_CREATED` / `ADMIN_BOOTSTRAP_PROMOTED`).
- **The command locks itself once any active SUPER_ADMIN exists.** It cannot be
  used later to create additional privileged accounts.
- After success, set `ADMIN_BOOTSTRAP_DISABLED=true` and remove
  `ADMIN_PASSWORD` from the environment/secret manager.
- Sign in at `/admin/login`, then enable TOTP MFA in **Admin Settings**.

Additional administrators are created/promoted only in **Admin Portal →
Administrator Accounts** (requires `admins.manage`, and SUPER_ADMIN for
SUPER_ADMIN grants). Every change is audited and revokes the target's live
sessions.

Password recovery for administrators uses `/admin/login → Forgot password`.
Recovery requests and completions are audited. Reset tokens are stored only as
SHA-256 hashes, expire after 30 minutes and are single-use.

---

## 5. Email / password reset

Use a transactional SMTP provider (Amazon SES, Postmark, SendGrid SMTP, Mailgun
SMTP, Zoho Mail, Google Workspace app password, etc.).

1. Verify the sending domain/address with the provider.
2. Create SMTP credentials.
3. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`,
   `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` in the API secrets.
4. Redeploy. **System Health → Email Provider** performs a real SMTP handshake
   and shows `Connected` only on success.
5. Request a password reset from `/auth/forgot-password` (advocate) or
   `/admin/login` (administrator) and confirm delivery.

Production behaviour:

- Reset tokens are never returned in API responses and never logged.
- The database stores only a SHA-256 hash with an expiry timestamp.
- Tokens are invalidated on use; expired/reused tokens are rejected.
- Responses are generic to prevent account enumeration.
- Requests are rate limited per email and per IP using Redis.
- Delivery failures are logged (sanitised) and audited, but the API response
  remains generic.

### Email verification (Phase 6)

Email verification links reuse the same SMTP transport. The account is marked
verified only when a valid, unexpired, single-use token is presented back to the
API. Existing users are never forced to verify. If SMTP is missing, the
Settings page and **System Health** report that honestly instead of claiming a
message was sent.

### Future-ready Email OTP (Phase 6)

Email OTP is **disabled by default** and uses no paid/third-party OTP API.

```env
EMAIL_OTP_ENABLED=false
EMAIL_OTP_EXPIRY_MINUTES=10
EMAIL_OTP_RESEND_COOLDOWN_SECONDS=60
EMAIL_OTP_MAX_ATTEMPTS=5
EMAIL_OTP_PURPOSE=LOGIN
EMAIL_OTP_HASH_SECRET=
```

- Keep `EMAIL_OTP_ENABLED=false` until SMTP is configured and verified.
- If enabled, set a dedicated `EMAIL_OTP_HASH_SECRET` (32+ random characters).
  Codes are stored only as HMAC-SHA256 digests, are single-use, expire, and are
  attempt-limited. Raw codes are never stored, logged or returned.
- OTP request/verify endpoints return `503` while disabled. Password sign-in is
  unaffected.
- Activating OTP for actual sign-in additionally requires a future login step
  that exchanges a verified OTP for JWTs; it is intentionally not enabled now.

---

## 6. Redis / distributed rate limiting

1. Create a managed Redis instance (Upstash, Redis Cloud, ElastiCache, Render
   Redis, Railway Redis, etc.).
2. Enable TLS if the provider supports it.
3. Set `REDIS_URL`:
   - TLS: `rediss://default:<password>@<host>:<port>`
   - non-TLS (private network): `redis://...`
4. Redeploy. **System Health → Redis** must show `Connected` and
   **Distributed Rate Limiting** must show `Active`.

Counters use an atomic Redis Lua script (`INCR` + `PEXPIRE`) keyed per
email/IP/operation, so limits are shared across all API instances. If Redis is
unavailable, the limiter degrades to process-local memory, reports
`Inactive`, and database account lockout continues to protect administrator
accounts. Production startup requires `REDIS_URL`, so distributed limiting is
not silently claimed as active.

Rate-limited flows include administrator login, administrator password-reset
requests/submissions, advocate password-reset requests/submissions and
authentication abuse protection.

---

## 7. Database and storage

The Prisma datasource in this repository is **SQLite**. `DATABASE_URL` is read
by `api/prisma/schema.prisma` through `env("DATABASE_URL")`. For a single-instance
deployment:

- Mount a persistent disk and set `DATABASE_URL=file:/data/advocate.db`
  (absolute path) or keep a persistent `api/prisma` directory.
- Relative SQLite paths are resolved from `api/prisma/`, so the development
  default `DATABASE_URL="file:./dev.db"` means `api/prisma/dev.db`.
- Mount a persistent disk for `LOCAL_UPLOAD_DIR`.

The active chain under `api/prisma/migrations/` contains the
`20261216000000_baseline` migration, generated from `schema.prisma`. The older
incremental migrations are preserved in `api/prisma/legacy-migrations/` for
audit only and are not applied (they duplicate objects already in the baseline).
Seven are byte-identical to their pre-remediation backups; one
(`20261105000000_document_revision_entitlement`) was re-encoded from UTF-16LE to
UTF-8 with its decoded SQL content preserved exactly.

Fresh database:

```bash
cd api
npx prisma migrate deploy
npx prisma generate
```

### Adopting an existing `db push` database (no migration history)

`prisma migrate resolve --applied` **only records a migration row in
`_prisma_migrations`**. It does **not** create tables and does **not** check that
the database matches the schema. Never use it on an empty or incomplete database.

Proceed only when a verified backup exists, the target is confirmed as the
intended database, `_prisma_migrations` has no conflicting history, and the
drift check reports zero differences:

```bash
cd api
# 1. Confirm the datasource path and current migration state
npx prisma migrate status

# 2. Mandatory zero-drift check (Prisma 5.22.0): exit 0 = no difference
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code

# 3. Only if step 2 exited 0: record the baseline (history only)
npx prisma migrate resolve --applied 20261216000000_baseline
npx prisma migrate status
npx prisma generate
```

Exit code `2` from the drift check means the database is empty, incomplete or
divergent — **stop**, restore the backup, or create a fresh database with
`npx prisma migrate deploy`. For schema experiments on a disposable database,
`npx prisma db push` remains available.

If you need multiple API instances or managed PostgreSQL, change the Prisma
`datasource` provider and `DATABASE_URL` together, generate a PostgreSQL
migration, and test before deployment. Do not point two SQLite writers at the
same file across hosts.

---

## 8. HTTPS

- Terminate TLS at the platform load balancer/reverse proxy.
- Set `TRUST_PROXY=1` so the API sees `X-Forwarded-Proto: https`.
- `FRONTEND_URL` must start with `https://` in production (startup validation).
- In production the API redirects plaintext GET requests to HTTPS and rejects
  plaintext non-GET requests with `403`.
- HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and a
  microphone `Permissions-Policy` are sent by the API.
- Browser dictation requires HTTPS (or localhost in development).

---

## 9. Deployment steps (choose one API path)

### Option A — Render/Railway API + Vercel web + managed Redis

1. Create the managed Redis instance; copy its TLS URL.
2. Create the API service from the `api/` directory:
   - Build: `npm ci && npx prisma generate && npm run build`
   - Start: `npx prisma migrate deploy && node dist/main`
   - Health check path: `/api/v1/document-payments/config` returns `401`
     without auth (proves the process is up) — use the platform’s TCP/HTTP
     check, not a public sensitive endpoint.
   - Add all API environment variables from §2 as secrets.
   - Attach a persistent disk for `api/prisma` and `api/uploads`.
3. Create the web service from `web/` on Vercel:
   - `NEXT_PUBLIC_API_URL=https://<api-host>`
   - Build `npm run build`, output handled by Next.js.
4. Set `FRONTEND_URL=https://<web-host>` and `CORS_ORIGINS` (if needed) on the
   API, then redeploy.
5. Configure the Razorpay webhook URL from §1.
6. Run the admin bootstrap command against the production database (§4).
7. Open Admin → System Health and resolve every non-green row.

### Option B — single Linux VM (nginx + systemd + Redis)

1. Install Node.js 20+, Redis, nginx and a TLS certificate (Let's Encrypt).
2. Create `/opt/advocate-desk`, copy `api/` and `web/`.
3. `api`: `npm ci && npx prisma migrate deploy && npx prisma generate && npm run build`.
4. `web`: `npm ci && npm run build`.
5. Run the API with a systemd unit
   (`EnvironmentFile=/etc/advocate-desk/api.env`,
   `ExecStart=/usr/bin/node /opt/advocate-desk/api/dist/main`).
6. Run Next.js with `npm run start` behind nginx, or use `next start` on
   `127.0.0.1:3000`.
7. nginx: proxy `api.example.com` → `127.0.0.1:3001` and
   `app.example.com` → `127.0.0.1:3000`; forward
   `X-Forwarded-Proto $scheme`; set `client_max_body_size 60m`.
8. Redis: bind to localhost, require a password, and set
   `REDIS_URL=redis://:<password>@127.0.0.1:6379`.
9. Follow §3–§6 for Razorpay, admin, email and Redis.

---

## 10. Post-deployment verification checklist

1. `GET /api/v1/document-payments/config` without a token returns `401`.
2. `POST /api/v1/admin/auth/login` with an advocate account is rejected and
   audited.
3. `GET /api/v1/admin/system/health` without an admin token returns `401/403`.
4. Admin → System Health: all required rows green (Password Reset may be
   `Pending` until the first completed reset).
5. Advocate forgot-password email arrives and the link opens
   `/auth/reset-password?token=...`.
6. Reusing the same reset link fails.
7. Razorpay live checkout creates an order; the document stays locked until
   server verification; the webhook delivery appears as `Verified`.
8. An invalid Razorpay signature is rejected with `401` and logged.
9. A duplicate webhook delivery returns `duplicate: true` without double
   unlocking or double-counting revenue.
10. Redis health is `Connected`; log in incorrectly more than the threshold
    from two API instances and confirm the shared counter blocks both.
11. Dictation works for `ta-IN` and `en-IN` in Chrome/Edge over HTTPS; the
    microphone button is disabled/absent in unsupported browsers.
12. An advocate sidebar/dashboard contains no Admin Portal link; navigating to
    `/admin` shows the administrator sign-in, never an advocate's admin console.
13. An advocate Bearer token against `/api/v1/admin/*` returns `403` (the token
    is not an administrator-scoped token), and missing/invalid tokens return
    `401`.
14. An `ADMIN` without a given permission receives `403` from that admin API even
    when the UI is bypassed, and the denial appears in **Security & Audit Logs**.
15. Suspending an administrator or changing their role/permissions immediately
    invalidates their existing tokens (`sessionVersion`), and the last active
    SUPER_ADMIN cannot be suspended or demoted.

## 11. Session and CSRF posture

This API authenticates with short-lived Bearer access tokens (default 15m) plus
a refresh token; it does not rely on ambient cookies. The web app stores the
tokens in `localStorage` under separate advocate (`ad_*`) and administrator
(`ad_admin_*`) keys, so signing in to one portal never overwrites the other.

Consequences:

- Cookie-based CSRF does not apply, because credentials are never attached
  automatically by the browser. There is no cookie-authenticated mutation route.
- Do **not** introduce cookie authentication without also adding `HttpOnly`,
  `Secure`, `SameSite=Lax|Strict`, and an antiforgery token for state-changing
  requests.
- Enforce a strict Content-Security-Policy at the web host to reduce XSS risk,
  since XSS is the main way a `localStorage` token could be stolen.
- All admin APIs require an administrator-scoped token (`scope: "admin"`), so an
  advocate token cannot be replayed against administrator routes.