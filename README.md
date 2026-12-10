# KasiVO — Kasir Virtual Online

*Smart Cashier, Smarter Business.* POS and business management for Indonesian UMKM.

## Requirements
- Node.js 22+
- PostgreSQL 16+

## Setup
```bash
npm install                 # also runs prisma generate
cp .env.example .env        # fill DATABASE_URL and BETTER_AUTH_SECRET
npx prisma migrate dev      # create tables
npm run dev                 # http://localhost:3000
```

## Scripts
| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript checks |
| `npm test` | Unit + integration tests (Vitest; integration needs `DATABASE_URL`) |
| `npx playwright test` | End-to-end test against a running app (`npm run build && npm start`); set `CHROME_PATH` to use a system Chrome |
| `npm run db:seed` | Sync permissions; add `-- --demo` for a flagged demo business (never in production) |
| `npm run db:migrate` | Create/apply a migration in development |

## Docs
- SRS: https://claude.ai/artifact/QLp1gRvW5HF99cy4UrgjYK
- Progress log: `docs/PROGRESS.md`
