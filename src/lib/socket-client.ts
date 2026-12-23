'use client';

import { io, type Socket } from 'socket.io-client';
import type {
  BallEvent,
  ChatMessage,
  InningsHighlight,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
} from './types';

export type ConnectionState = 'connecting' | 'live' | 'syncing' | 'offline';

export interface MatchSocketCallbacks {
  onStatus: (status: ConnectionState) => void;
  onBall: (ball: BallEvent) => void;
  onCommentary: (ev: { seq: number; commentary: string; source: 'template' | 'gemini' }) => void;
  onChat: (msg: ChatMessage) => void;
  onMatchState: (match: MatchSummary) => void;
  onHighlights: (ev: { innings: 1 | 2; cycleNumber: number; highlights: InningsHighlight[] }) => void;
  onLeaderboard: (ev: {
    overNumber: number;
    innings: 1 | 2;
    actualRuns: number;
    actualBucket: PredictionBucket;
    entries: LeaderboardEntry[];
  }) => void;
  onReplayComplete: (ev: { replayedCount: number; since: number; latestSeq: number }) => void;
  getLastSeq: () => number;
}

export function connectMatchSocket(matchId: string, cb: MatchSocketCallbacks): () => void {
  cb.onStatus('connecting');

  const socket: Socket = io({
    path: '/ws',
    query: {
      matchId,
      since: String(cb.getLastSeq()),
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });

  let hasConnectedOnce = false;

  socket.on('connect', () => {
    const since = cb.getLastSeq();
    if (hasConnectedOnce) {
      cb.onStatus('syncing');
      socket.emit('subscribe', { matchId, since });
    } else {
      cb.onStatus('syncing');
      hasConnectedOnce = true;
    }
  });

  socket.on('disconnect', () => {
    cb.onStatus('offline');
  });

  socket.on('connect_error', () => {
    cb.onStatus('offline');
  });

  socket.on('ball', (ball: BallEvent) => {
    cb.onBall(ball);
  });

  socket.on('commentary', (ev: { seq: number; commentary: string; source: 'template' | 'gemini' }) => {
    cb.onCommentary(ev);
  });

  socket.on('chat', (msg: ChatMessage) => {
    cb.onChat(msg);
  });

  socket.on('match_state', (ev: { match: MatchSummary }) => {
    if (ev?.match) cb.onMatchState(ev.match);
  });

  socket.on(
    'innings_highlights',
    (ev: { innings: 1 | 2; cycleNumber: number; highlights: InningsHighlight[] }) => {
      cb.onHighlights(ev);
    }
  );

  socket.on(
    'leaderboard',
    (ev: {
      overNumber: number;
      innings: 1 | 2;
      actualRuns: number;
      actualBucket: PredictionBucket;
      entries: LeaderboardEntry[];
    }) => {
      cb.onLeaderboard(ev);
    }
  );

  socket.on(
    'replay_complete',
    (ev: { replayedCount: number; since: number; latestSeq: number }) => {
      cb.onStatus('live');
      cb.onReplayComplete(ev);
    }
  );

  return () => {
    socket.removeAllListeners();
    socket.disconnect();
  };
}
