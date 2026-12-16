# Advocate Desk — Web Frontend

Next.js 16 / React 19 frontend for the Advocate Desk legal practice management platform.

## Development

Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:3001`). Then, from this directory:

```bash
npm install
npm run dev
```

The app is served at [http://localhost:3000](http://localhost:3000) and expects the API in `../api` to be running on port `3001`.

## Production Build

```bash
npm run build
npm run start
```

## Quality Checks

```bash
npx tsc --noEmit
npm run lint
```

For full setup instructions, environment variables, deployment and security guidance, see the [root README](../README.md), [deployment guide](../docs/deployment/production-deployment.md) and [security policy](../SECURITY.md).

This package is proprietary (`"private": true`, `"license": "UNLICENSED"`). See [CONTRIBUTING.md](../CONTRIBUTING.md).
