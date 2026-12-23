# Krikbuzz Live — API & WebSocket Contract

Base URL (local): `http://localhost:3000`

All JSON endpoints accept and return `application/json`.
Authentication accepts **either**:
- `Authorization: Bearer <jwt>` header
- `kb_token` `HttpOnly` cookie (set automatically by signup/login)

---

## 1. Health

### `GET /api/health`
Returns server, database, AI provider, simulator, and realtime client status.

**Response `200 OK`**
```json
{
  "status": "ok",
  "service": "krikbuzz-live",
  "version": "1.0.0",
  "database": { "mode": "sqlite", "connected": true },
  "ai": { "provider": "local-fallback", "configured": false, "model": "gemini-2.0-flash" },
  "simulator": { "enabled": true, "intervalMs": 2800, "runningMatches": ["demo"] },
  "realtime": { "connectedClients": 1, "redisEnabled": false },
  "timestamp": "2026-12-23T10:30:00.000Z"
}
```

---

## 2. Authentication

### `POST /api/auth/signup`
Creates a new user account. **Server always assigns role `"fan"`** (client-supplied role is ignored).

**Body**: `{ "email": "fan@example.com", "password": "StrongPassword123", "displayName": "Aarav Fan" }`
**Responses**: `201 Created` (`{ user, token }`), `400 Validation Error`, `409 EMAIL_EXISTS`.

### `POST /api/auth/login`
**Body**: `{ "email": "fan@example.com", "password": "StrongPassword123" }`
**Responses**: `200 OK` (`{ user, token }`), `401 INVALID_CREDENTIALS`.

### `GET /api/auth/me`
Returns `{ user }` or `{ user: null }`.

### `POST /api/auth/logout`
Clears the `kb_token` cookie.

---

## 3. Matches & Ball Replay

### `GET /api/matches`
Returns all matches (permanent `demo` match listed first).

### `GET /api/matches/:id`
Returns `{ match, nextOpenOver, highlights, leaderboard, chat, myPredictions }`.

### `GET /api/matches/:id/balls?since=<seq>`
Returns all deliveries with `seq > since` ordered strictly ascending.

**Response `200 OK`**
```json
{
  "matchId": "demo",
  "since": 5,
  "latestSeq": 8,
  "count": 3,
  "balls": [
    {
      "type": "ball",
      "matchId": "demo",
      "seq": 6,
      "innings": 1,
      "overNumber": 2,
      "overLabel": "1.1",
      "isLegal": true,
      "isFreeHit": false,
      "runsOffBat": 4,
      "extraType": null,
      "extraRuns": 0,
      "totalRuns": 4,
      "eventLabel": "4",
      "commentary": "Cracking four! ...",
      "commentarySource": "template"
    }
  ]
}
```

---

## 4. Predictions & Leaderboard

### `POST /api/matches/:id/predictions` *(Auth required)*
Submits a next-over runs prediction.
- Buckets: `"0-5"`, `"6-10"`, `"11+"`
- One prediction per user per `(cycle, innings, overNumber)`
- Locks automatically when the first ball of that over is delivered

**Body**: `{ "bucket": "6-10", "overNumber": 2, "innings": 1 }`
(`overNumber` and `innings` optional — default to next open over.)

**Responses**:
- `201 Created`: `{ prediction }`
- `401 Unauthorized`
- `409 OVER_LOCKED` / `409 DUPLICATE_PREDICTION`

**Scoring (transactional at over end)**:
- Exact bucket: **10 points**
- Adjacent bucket (`0-5`↔`6-10`, `6-10`↔`11+`): **3 points**
- Opposite (`0-5`↔`11+`): **0 points**

### `GET /api/matches/:id/predictions` *(Auth required)*
Lists the authenticated user's predictions and next open over.

### `GET /api/matches/:id/leaderboard`
Returns ranked fans with `totalPoints`, `exactHits`, `adjacentHits`, `accuracyPct`, plus `me` when signed in.

---

## 5. Fan Chat & Moderation

### `GET /api/matches/:id/chat`
Returns recent moderation-approved chat messages.

### `POST /api/matches/:id/chat` *(Auth required)*
**Body**: `{ "message": "What a six!!" }`

- **Rate limit**: max **5 messages per 10 seconds per user** → returns **`429 Too Many Requests`** with `Retry-After` header.
- **AI + rule moderation**: abusive, profane, threatening, or spam content is **never persisted or broadcast** → returns **`422 Unprocessable Entity`** (`{ error, code: "MODERATION_BLOCKED" }`).
- **Success**: `201 Created` (`{ message }`) and broadcasts live over `/ws`.

---

## 6. Ask the Match (Grounded AI)

### `POST /api/matches/:id/ask`
**Body**: `{ "question": "How many wides and no-balls were bowled?" }`

**Response `200 OK`**
```json
{
  "question": "How many wides and no-balls were bowled?",
  "answer": "In innings 1, Mumbai Blaze have 3 total extras: 2 wides, 1 no-balls, 0 byes, and 0 leg-byes.",
  "grounded": true,
  "refused": false,
  "source": "local-grounded",
  "evidence": ["Extras total: 3", "WD 2, NB 1, B 0, LB 0"]
}
```
Questions that cannot be answered from stored match data return `refused: true` without fabricating stats.

---

## 7. Simulator Control *(Admin only)*

### `POST /api/matches/:id/simulate`
Enforces `role === 'admin'` server-side (`401` if unauthenticated, `403` if `fan`).

**Body options**:
- `{ "action": "step" }` — bowl 1 delivery
- `{ "action": "burst", "count": 6 }` — bowl 1–12 deliveries sequentially
- `{ "action": "custom", "delivery": { "extraType": "wide" } }` — inject specific delivery for QA
- `{ "action": "start" }` / `{ "action": "pause" }` — control continuous simulator
- `{ "action": "reset" }` — start new cycle while preserving monotonic `seq` numbers

---

## 8. Real-Time WebSocket Contract (`/ws`)

Supports **both** Socket.IO (`path: '/ws'`) and plain RFC6455 WebSocket (`ws://host/ws?matchId=demo&since=<seq>`).

### Socket.IO Example
```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  path: '/ws',
  query: { matchId: 'demo', since: '0' },
});

socket.on('ball', (ball) => {
  // ball.type === 'ball' and ball.seq is strictly increasing integer
});
```

### Raw WebSocket Example
```ts
const ws = new WebSocket('ws://localhost:3000/ws?matchId=demo&since=5');
ws.onmessage = (event) => {
  const payload = JSON.parse(event.data);
  // payload.type: 'ball' | 'commentary' | 'chat' | 'leaderboard' | 'innings_highlights' | 'match_state' | 'replay_complete'
};
```

### Replay & Deduplication Guarantee
On connection with `since=<N>`, the server:
1. Subscribes to the live event bus and buffers incoming events.
2. Reads all persisted balls where `seq > N` ordered ascending from the database.
3. Emits every missed ball strictly in order, tracking `lastSentSeq`.
4. Emits `{ type: "replay_complete", matchId, replayedCount, since, latestSeq }`.
5. Flushes buffered live events skipping any event with `seq <= lastSentSeq`.
