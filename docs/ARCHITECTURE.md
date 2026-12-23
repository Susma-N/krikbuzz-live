# Krikbuzz Live — System Architecture

## Overview

```mermaid
flowchart LR
    Client["Next.js Mobile-First UI"]
    WS["Socket.IO + Raw WS (/ws)"]
    API["Next.js API Route Handlers"]
    Sim["Continuous Ball Simulator"]
    Engine["Pure Cricket Scoring Engine"]
    Bus["Realtime Event Bus"]
    Repo["Transactional Repository"]
    DB[("PostgreSQL / Supabase\nor Local SQLite Fallback")]
    AI["Gemini AI + Grounded Fallbacks"]

    Client <-->|REST + JWT| API
    Client <-->|Replay & Live Events| WS
    Sim -->|Every 2.8s| Engine
    API -->|Admin simulate| Engine
    Engine --> Repo
    Repo -->|ACID Transaction| DB
    Repo -->|Instant Ball Event| Bus
    Bus --> WS
    Sim -.->|Async Non-Blocking| AI
    API -->|Ask & Moderation| AI
```

## Key Design Decisions

### 1. Monotonic Sequence Numbers & Restart Safety
- Every match tracks `last_seq` on the `matches` row.
- The `balls` table enforces `UNIQUE (match_id, seq)`.
- Inside `recordBallTransaction()`, the server locks the match row (`FOR UPDATE` on PostgreSQL, `BEGIN IMMEDIATE` on SQLite) and computes `nextSeq = Math.max(match.lastSeq, MAX(balls.seq)) + 1`.
- Even after a server crash or a demo cycle reset, `seq` **never resets and never collides**.

### 2. Reconnection Replay Without Gaps or Duplicates
- Connecting to `/ws?matchId=<id>&since=<seq>` runs `attachMatchStream()`:
  - Subscribes to the live bus first and buffers live events during replay.
  - Queries persisted balls `seq > since ORDER BY seq ASC`.
  - Streams missed balls, sends `replay_complete`, and flushes buffered events while filtering `seq <= lastSentSeq`.
- The frontend tracks `seenSeqsRef` and `lastSeqRef` to guarantee idempotent rendering.

### 3. Transactional Prediction Scoring
- Predictions live in `predictions` with `UNIQUE (match_id, user_id, cycle_number, innings, over_number)`.
- Lock check happens inside a transaction against actual rows in `balls` for that over.
- When an over completes, `scoreOverPredictionsTx()` executes inside the **exact same database transaction** as the ball insert, guaranteeing consistent scores and leaderboard totals.

### 4. Non-Blocking AI Pipeline
- Ball commitment and Socket.IO broadcast happen **immediately** with crisp, zero-latency template commentary.
- Gemini commentary enhancement runs in a detached background promise, updates the DB row, and pushes a `{ type: "commentary", seq, commentary, source: "gemini" }` event without stalling the 2.8s simulator cadence.
- Innings highlights (exactly 3) run asynchronously when innings 1 or 2 ends.
- Ask the Match constructs a strict JSON fact sheet from stored DB records and refuses out-of-scope questions rather than fabricating statistics.

### 5. Database Portability
- `DatabaseAdapter` abstracts `PostgresAdapter` (`pg`) and `SqliteAdapter` (`node:sqlite`).
- Both run parameterized queries, foreign keys, UNIQUE constraints, and real ACID transactions.
- Supabase SQL migrations live in `supabase/migrations/` with Row-Level Security (RLS) enabled.
- Service-role credentials remain strictly server-side (`src/server/config.ts`).

### 6. Optional Horizontal Scaling
- For single-instance deployments, the in-process `RealtimeBus` handles all fan-out cleanly with minimal overhead.
- When deploying multiple replicas, set `REDIS_URL` and swap in `@socket.io/redis-adapter` + Redis pub/sub inside `src/server/realtime/bus.ts`.
