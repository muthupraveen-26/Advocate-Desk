# Contributing to Advocate Desk

Thank you for your interest in Advocate Desk.

This repository is currently **proprietary** (`"private": true`). External contributions are only accepted from authorized collaborators.

## Development Workflow

1. Never commit `.env`, `.env.local`, local databases (`*.db`), logs (`*.log`), or uploaded files (`api/uploads/`).
2. Before submitting changes, run the checks that exist in each package:
   - `api/`: `npm run typecheck` (TypeScript type check via `tsc --noEmit`) and `npm run build`.
   - `web/`: `npx tsc --noEmit` and `npm run build`.
3. The API has no unit-test runner configured; integration/validation scripts live in `api/scripts/tests/` and `scripts/testing/`.
4. `web` has ESLint 9 + `eslint-config-next` installed (`npm run lint`), but the existing codebase currently reports pre-existing violations (around 413 errors and 46 warnings, mostly `@typescript-eslint/no-explicit-any`). Running `npm run lint` therefore exits non-zero. It is a **non-gating cleanup task**, not a release gate; `web` TypeScript checking (`npx tsc --noEmit`) and the production build (`npm run build`) are the enforced web checks. Do not claim a green lint run until the violations are resolved.
5. Keep all example configurations in `.env.example` free of real credentials.
