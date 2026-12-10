# KasiVO progress log

SRS v0.1 (approved 2026-12-10): https://claude.ai/artifact/QLp1gRvW5HF99cy4UrgjYK

## Phase 1: Foundation (in progress)

| Step | Status |
| --- | --- |
| Project init: Next.js 16.5, TypeScript strict, Tailwind 4, ESLint, Prettier, Vitest, CI | Done |
| Prisma 7 schema + first migration (38 tables incl. Better Auth core) | Done |
| Money, time and permission modules with unit tests | Done |
| shadcn/ui, design tokens, app shell, sidebar, top bar | Blocked: ui.shadcn.com not allowed by the build environment's network policy |
| Better Auth wiring, business registration, users, roles guard, audit log | Not started |
| Dashboard layout with real queries | Not started |
| Store and outlet settings (basic) | Not started |
| Seed: permissions, default roles, optional demo tenant (isDemo) | Not started |

## Decisions
- 2026-12-10: Better Auth replaces Auth.js (SRS Q1).
- 2026-12-10: Q2–Q8 take the SRS recommended answers (online-only MVP, tax off by default, no restaurant module in v1, pilot-first, no negative stock by default, browser printing, optional cash rounding).
