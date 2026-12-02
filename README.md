# Threadly — Daily Connection Puzzle

A daily clue-based connection puzzle. Infer the hidden connection from progressively revealed clues, submit guesses, build streaks, and share spoiler-free results.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · PostgreSQL (Neon) · Prisma 5 · NextAuth v5 (Neon Auth OIDC) · Sentry · Tailwind CSS 4

**Live app:** https://threadly-ruddy.vercel.app · **Custom domain:** https://threadly.frpboy.in

## Quick start (local dev)

```bash
# 1. Clone
git clone https://github.com/frpboy/Threadly.git
cd Threadly/apps/web

# 2. Install (Node 20 recommended – see .nvmrc)
npm install

# 3. Env
cp .env.example .env.local
# Edit .env.local – set DATABASE_URL, AUTH_SECRET, ADMIN_SECRET
# Generate secrets:
#   openssl rand -base64 32   # AUTH_SECRET
#   openssl rand -hex 32      # ADMIN_SECRET

# 4. Database (Postgres)
# Option A – local Docker Postgres
docker run -d --name threadly-db -e POSTGRES_USER=threadly -e POSTGRES_PASSWORD=threadly -e POSTGRES_DB=threadly -p 5432:5432 postgres:16-alpine
# Option B – Neon (recommended for prod): paste your Neon connection string into DATABASE_URL

# 5. Migrate + seed
npx prisma migrate deploy
# First run seeds a fallback daily puzzle automatically via /api/daily

# 6. Run
npm run dev
# Open http://localhost:3000 – GET /api/health should return { status: "ok" }
```

## Production – Vercel (recommended)

1. Push to `main`. Vercel auto-deploys from `apps/web` (root `vercel.json` present).
2. In Vercel → Project → Settings → Environment Variables set:
   - `DATABASE_URL` (Neon pooled + direct – use pooled for runtime)
   - `AUTH_SECRET`, `AUTH_URL` (your production URL), `NEXTAUTH_URL`
   - `NEON_AUTH_URL`, `NEON_AUTH_CLIENT_ID`, `NEON_AUTH_CLIENT_SECRET`
   - `ADMIN_SECRET`, `GEMINI_API_KEY` (optional), `NEXT_PUBLIC_SENTRY_DSN`
3. Run `npx prisma migrate deploy` against the production DB once, then redeploy.
4. Create puzzles via `/api/admin/publish` (Bearer `ADMIN_SECRET`) or use the mock AI fallback in `/api/admin/generate-ai`.

The production dashboard is at `/admin` (requires `ADMIN_SECRET` via `x-admin-token` / `Authorization: Bearer`).

## Production – Docker / self-hosted

```bash
export AUTH_SECRET="$(openssl rand -base64 32)"
export ADMIN_SECRET="$(openssl rand -hex 32)"
docker compose up --build -d
# App: http://localhost:3000  Health: http://localhost:3000/api/health
# First boot: docker compose exec app npx prisma migrate deploy
```

`Dockerfile` builds a production standalone image with a non-root user and a healthcheck.

## API overview

| Method | Route | Auth | Purpose |
|--------|-------|------|---------|
| GET | `/api/health` | public | DB ping + version – use for uptime monitors |
| GET | `/api/daily` | public | Today's puzzle (clue 1 only, spoiler-free) |
| POST | `/api/guess` | public (guest/session) | Submit guess – server-authoritative scoring, 30 req/min/IP |
| POST | `/api/clue` | public | Reveal next clue after an attempt – 60 req/min/IP |
| GET | `/api/archive` | public | Archive list |
| GET | `/api/leaderboard` | public | Current season leaderboard (read-only) |
| POST | `/api/leaderboard` | — | **Rejected (403)** – direct scores blocked; use `/api/guess` only |
| POST | `/api/admin/publish` | `ADMIN_SECRET` | Publish/schedule a puzzle |
| POST | `/api/admin/generate-ai` | `ADMIN_SECRET` | Generate puzzles (Gemini fallback) |
| GET/POST | `/api/auth/*` | OIDC | Neon Auth via NextAuth |

## Security & reliability

- Fail-closed admin auth (`lib/adminAuth.ts` with timing-safe compare)
- Server-authoritative clues & scoring – client `clues_revealed` is never trusted blindly
- Rate limiting on guess/clue, input validation (length caps, type checks)
- Security headers (CSP, frame-ancestors, nosniff) via `next.config.ts`
- Sentry with PII off + transaction privacy containment (`tracesSampleRate 0`)
- Prisma migrations committed under `apps/web/prisma/migrations/`

## Tests

```bash
cd apps/web
npm run lint
npm run typecheck   # npx tsc --noEmit
npm run test        # node --test services/*.test.mjs
npm run build
```

CI (`.github/workflows/ci.yml`) runs lint + typecheck + tests + build + Docker build on every push/PR.

## Docs

See `docs/` – PRD, database, API contracts, game rules, deployment guide (`23-deployment-guide.md`), monitoring (`24-monitoring-observability.md`), release checklist (`28-release-checklist.md`).

## License

Private app – see GitHub repo visibility. Sentry DSN is a public client key, safe to expose.
