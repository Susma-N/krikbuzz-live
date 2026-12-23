import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { WebSocketServer, type WebSocket } from 'ws';
import type { RealtimeServerEvent } from '../../lib/types.js';
import { getBallsSince, getMatchById } from '../db/repository.js';
import { getRealtimeBus } from './bus.js';

export interface RealtimeServerHandle {
  io: SocketIOServer;
  wss: WebSocketServer;
  close(): Promise<void>;
}

function parseSince(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
}

/**
 * Replays all missed balls strictly in ascending `seq` order, then live events
 * arriving during replay are buffered & deduplicated by `seq` so NO ball is
 * ever missed or duplicated during reconnect!
 */
async function attachMatchStream(
  matchId: string,
  initialSince: number,
  sendEvent: (event: RealtimeServerEvent) => void
): Promise<() => void> {
  const bus = getRealtimeBus();
  let lastSentSeq = initialSince;
  let replaying = true;
  const buffer: RealtimeServerEvent[] = [];

  const emitDeduped = (ev: RealtimeServerEvent) => {
    if (ev.type === 'ball') {
      if (ev.seq <= lastSentSeq) return;
      lastSentSeq = ev.seq;
    }
    sendEvent(ev);
  };

  const unsubscribe = bus.subscribe(matchId, (event) => {
    if (replaying) {
      buffer.push(event);
      return;
    }
    emitDeduped(event);
  });

  try {
    const BATCH_SIZE = 1000;
    let cursor = initialSince;
    let replayedCount = 0;

    while (true) {
      const batch = await getBallsSince(matchId, cursor, BATCH_SIZE);
      if (batch.length === 0) break;

      const batchLastSeq = batch[batch.length - 1].seq;
      if (batchLastSeq <= cursor) break; // Guard against non-advancing cursor

      for (const ball of batch) {
        if (ball.seq > lastSentSeq) {
          emitDeduped(ball);
          replayedCount += 1;
        }
      }

      cursor = Math.max(batchLastSeq, lastSentSeq);
      if (batch.length < BATCH_SIZE) break;
    }

    const match = await getMatchById(matchId);
    sendEvent({
      type: 'replay_complete',
      matchId,
      replayedCount,
      since: initialSince,
      latestSeq: match?.lastSeq ?? lastSentSeq,
    });
  } catch (err) {
    console.error(`[Realtime:${matchId}] replay error:`, err instanceof Error ? err.message : err);
  } finally {
    replaying = false;
    while (buffer.length > 0) {
      const ev = buffer.shift();
      if (ev) emitDeduped(ev);
    }
  }

  return unsubscribe;
}

/**
 * Attaches BOTH:
 * 1. Socket.IO server at path `/ws` (primary real-time transport used by Next.js client).
 * 2. Plain RFC6455 WebSocket endpoint at `/ws?matchId=<id>&since=<seq>` (when request lacks `EIO=`),
 *    ensuring automated scripts & raw WebSocket clients can also connect directly to `/ws`.
 */
export function attachRealtimeServers(httpServer: http.Server): RealtimeServerHandle {
  const bus = getRealtimeBus();

  const io = new SocketIOServer(httpServer, {
    path: '/ws',
    cors: {
      origin: true,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    // Prevent Socket.IO from destroying plain WS upgrades that don't carry EIO=
    destroyUpgrade: false,
  });

  io.on('connection', (socket: Socket) => {
    bus.incrementClients();
    let currentUnsub: (() => void) | null = null;
    let activeMatchId = '';

    const bindMatch = async (matchId: string, sinceSeq: number) => {
      const cleanMatchId = (matchId || 'demo').trim();
      if (currentUnsub) {
        currentUnsub();
        currentUnsub = null;
      }
      if (activeMatchId) {
        void socket.leave(`match:${activeMatchId}`);
      }
      activeMatchId = cleanMatchId;
      void socket.join(`match:${cleanMatchId}`);

      currentUnsub = await attachMatchStream(cleanMatchId, sinceSeq, (ev) => {
        socket.emit(ev.type, ev);
        if (ev.type === 'ball') {
          socket.emit('message', ev);
        }
      });
    };

    const qMatchId = typeof socket.handshake.query.matchId === 'string'
      ? socket.handshake.query.matchId
      : 'demo';
    const qSince = parseSince(socket.handshake.query.since);
    void bindMatch(qMatchId, qSince);

    socket.on('subscribe', (payload: { matchId?: string; since?: number }) => {
      const targetMatch = payload?.matchId || activeMatchId || 'demo';
      const since = parseSince(payload?.since ?? 0);
      void bindMatch(targetMatch, since);
    });

    socket.on('disconnect', () => {
      bus.decrementClients();
      if (currentUnsub) {
        currentUnsub();
        currentUnsub = null;
      }
    });
  });

  // Raw WebSocket server mounted on /ws when no Engine.IO query param (EIO=) is present
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    bus.incrementClients();
    const parsedUrl = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (parsedUrl.searchParams.get('matchId') || 'demo').trim();
    const since = parseSince(parsedUrl.searchParams.get('since'));

    let unsub: (() => void) | null = null;

    const sendJson = (ev: RealtimeServerEvent) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(ev));
      }
    };

    void attachMatchStream(matchId, since, sendJson).then((cleanup) => {
      unsub = cleanup;
    });

    ws.on('message', (raw) => {
      const text = raw.toString();
      if (text === 'ping') {
        sendJson({ type: 'pong', timestamp: new Date().toISOString() });
      }
    });

    ws.on('close', () => {
      bus.decrementClients();
      if (unsub) {
        unsub();
        unsub = null;
      }
    });
  });

  // Intercept non-Engine.IO upgrades on /ws and route them to raw `ws`
  httpServer.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/ws')) return;
    if (rawUrl.includes('EIO=')) return; // Handled automatically by Socket.IO

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  return {
    io,
    wss,
    async close() {
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
    },
  };
}
