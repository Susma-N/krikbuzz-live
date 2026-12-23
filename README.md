# Krikbuzz Live

An original, mobile-first, real-time cricket match centre for Indian cricket fans built with **Next.js**, **TypeScript**, **Tailwind CSS**, **PostgreSQL / Supabase**, **Socket.IO**, and **Gemini AI**.

---

## Features

- **Live Match Centre**: Real-time scoreboard (runs, wickets, overs, CRR, RRR, target), crease batters, current bowler, this-over ball strip, full batting/bowling scorecard, and animated ball-by-ball feed.
- **Authentic Cricket Scoring Engine**: Accurately handles legal deliveries, **wides**, **no-balls** (with free-hit wicket protection), **byes**, **leg-byes**, strike rotation, bowler rotation, over transitions, innings transitions, and target chases.
- **Permanent Continuous Demo Match (`demo`)**: Streams at least one delivery every 3 seconds (`2800ms` default) with monotonically increasing, restart-safe `seq` numbers stored transactionally.
- **Real-Time Updates & Replay (`/ws`)**: Both **Socket.IO** (`path: '/ws'`) and raw **WebSocket** (`/ws?matchId=<id>&since=<seq>`) replay all missed deliveries strictly in order with zero gaps or duplicates on reconnect.
- **Next-Over Predictions & Live Leaderboard**: Predict `0-5`, `6-10`, or `11+` runs before an over starts. Locks automatically on the first delivery, enforces one prediction per user per over, and awards **10 pts** (exact) / **3 pts** (adjacent) inside a database transaction.
- **Moderated Fan Chat**: Real-time match chat enforcing **max 5 messages per 10 seconds per user** (`HTTP 429`) and AI + rule-based abuse moderation (`HTTP 422`).
- **Gemini AI Features**:
  - **Non-blocking 1-line commentary** upgraded asynchronously after every ball is broadcast.
  - **Ask the Match** strictly grounded in stored DB records — never invents stats and explicitly refuses out-of-scope questions.
  - **3 Innings Highlights** automatically generated when an innings ends.
- **Secure Authentication & RBAC**: `scrypt` password hashing with `timingSafeEqual`, HS256 JWTs (`HttpOnly` cookie + `Bearer` token), public signup locked to `fan`, and server-side `admin` enforcement on simulation controls.
- **Zero-Config Local Development Fallback**: Automatically uses persistent local SQLite (`node:sqlite` → `./data/krikbuzz.sqlite`) and grounded local AI fallbacks when `DATABASE_URL` or `GEMINI_API_KEY` are not configured.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Backend | Node.js custom HTTP server, TypeScript, Zod validation |
| Real-Time | Socket.IO + raw `ws` WebSocket endpoint on `/ws` |
| Database | PostgreSQL / Supabase (production), `node:sqlite` WAL fallback (local dev) |
| AI | Google Gemini REST API (`gemini-2.0-flash`) + grounded local fallback |
| Auth | `jose` (HS256 JWT) + Node `crypto.scrypt` |
| Testing | Node.js built-in test runner (`tsx --test`) |

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js 22+** (built-in `node:sqlite` available on Node 22.5+/24+/26+)
- **npm** (On Windows PowerShell if `npm` scripts are restricted, run `npm.cmd`)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
With no external keys configured, Krikbuzz Live runs **fully out of the box** using:
- Local persistent SQLite database at `./data/krikbuzz.sqlite`
- Grounded local AI commentary, moderation, highlights, and Ask the Match
- Continuous demo match simulator (`demo`) every `2800ms`

**Admin account seeding** (idempotent — existing admin accounts are never overwritten):
- Set `SEED_ADMIN_EMAIL` (default `admin@krikbuzz.live`) and a strong `SEED_ADMIN_PASSWORD` in `.env.local` if you want an admin account created on startup.
- In local development, leaving `SEED_ADMIN_PASSWORD` unset skips admin creation with a warning.
- In production, `SEED_ADMIN_PASSWORD` is **required** when no admin account exists yet (the server fails safely rather than creating an insecure default account).

### 4. Start Development Server
```bash
npm run dev
```
Open **http://localhost:3000** in your browser.

---

## Connecting External Services (Production)

### Supabase / PostgreSQL
1. Create a Supabase project (or any PostgreSQL 15+ database).
2. Run the migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_seed_matches.sql`
   *(Or let the server run them automatically on startup when `DATABASE_URL` is set.)*
3. Set in your server environment:
   ```env
   DATABASE_URL=postgresql://postgres:<password>@db.<project>.supabase.co:5432/postgres
   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   ```
   > **Security**: Never prefix `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL` with `NEXT_PUBLIC_`.

### Google Gemini API
1. Get an API key from Google AI Studio.
2. Set in `.env.local` (or hosting dashboard):
   ```env
   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-2.0-flash
   ```

### Multi-Instance Scaling (Optional)
If running multiple server replicas behind a load balancer, set `REDIS_URL` and attach the Socket.IO Redis adapter in `src/server/realtime/ws-server.ts`. Single-instance deployments require no Redis setup.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start dev server with Next.js + Socket.IO + live simulator |
| `npm run typecheck` | Run strict TypeScript check for frontend and server |
| `npm test` | Run automated unit, API, DB transaction, and WebSocket replay tests |
| `npm run build` | Build production Next.js bundle + compile `server.ts` |
| `npm start` | Start compiled production server (`dist-server/server.js`) |

---

## Deployment

### Docker
```bash
docker build -t krikbuzz-live .
docker run -p 3000:3000 \
  -e NODE_ENV=production \
  -e JWT_SECRET="replace-with-32-byte-random-secret" \
  -e DATABASE_URL="postgresql://..." \
  -e GEMINI_API_KEY="..." \
  krikbuzz-live
```

### Render
This repo includes `render.yaml` configured for a single Node.js web service supporting persistent WebSockets. Connect your GitHub repo on Render and supply `DATABASE_URL`, `GEMINI_API_KEY`, and `JWT_SECRET`.

> **Note on Vercel**: Because Krikbuzz Live runs a persistent Socket.IO / WebSocket server and continuous ball simulator, deploy it on a persistent Node host (**Render**, **Railway**, **Fly.io**, or **Docker**) rather than serverless-only functions.

---

## Documentation

- [API & WebSocket Contract](docs/API.md)
- [Architecture & Database Design](docs/ARCHITECTURE.md)
- [Development Log](DEVELOPMENT_LOG.md)
