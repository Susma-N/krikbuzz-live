import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { io as ioClient } from 'socket.io-client';
import WebSocket from 'ws';
import type { BallEvent, RealtimeServerEvent } from '../src/lib/types.js';
import { ensureBootstrapped, resetBootstrapForTest } from '../src/server/bootstrap.js';
import { resetConfigCache } from '../src/server/config.js';
import { getSimulator } from '../src/server/cricket/simulator.js';
import { setDbForTest } from '../src/server/db/index.js';
import { getInningsHighlights } from '../src/server/db/repository.js';
import { resetSeedFlagForTest } from '../src/server/db/seed.js';
import { SqliteAdapter } from '../src/server/db/sqlite-adapter.js';
import { attachRealtimeServers, type RealtimeServerHandle } from '../src/server/realtime/ws-server.js';

describe('Real-Time Socket.IO, Raw WebSocket Replay & Innings Highlights', () => {
  let db: SqliteAdapter;
  let server: http.Server;
  let realtime: RealtimeServerHandle;
  let port: number;

  before(async () => {
    process.env.SIMULATOR_ENABLED = 'false';
    process.env.GEMINI_API_KEY = '';
    resetConfigCache();
    resetBootstrapForTest();
    resetSeedFlagForTest();

    db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);
    await ensureBootstrapped({ startSimulator: false });

    server = http.createServer();
    realtime = attachRealtimeServers(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  after(async () => {
    getSimulator().stopAll();
    await realtime.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    setDbForTest(null);
  });

  it('Socket.IO replays missed balls in order with zero duplicates after reconnect', async () => {
    const sim = getSimulator();
    // Pre-generate 5 balls before client connects
    for (let i = 0; i < 5; i++) {
      await sim.simulateOneBall('demo', { runsOffBat: 1 });
    }

    const receivedSeqs: number[] = [];
    const socket = ioClient(`http://127.0.0.1:${port}`, {
      path: '/ws',
      query: { matchId: 'demo', since: '2' }, // Missed seq 3, 4, 5!
      transports: ['websocket'],
      reconnection: false,
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Socket.IO replay timed out')), 4000);
      socket.on('ball', (ev: BallEvent) => {
        assert.equal(ev.type, 'ball');
        receivedSeqs.push(ev.seq);
      });
      socket.on('replay_complete', () => {
        // Now simulate 2 live balls after replay completes
        void (async () => {
          await sim.simulateOneBall('demo', { runsOffBat: 4 });
          await sim.simulateOneBall('demo', { runsOffBat: 6 });
          setTimeout(() => {
            clearTimeout(timeout);
            socket.disconnect();
            resolve();
          }, 200);
        })();
      });
      socket.on('connect_error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.deepEqual(receivedSeqs, [3, 4, 5, 6, 7]);
  });

  it('Raw WebSocket /ws?matchId=demo&since=4 replays balls 5..7 strictly in order', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=4`);
    const seqs: number[] = [];

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Raw WS replay timed out')), 4000);
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString()) as RealtimeServerEvent;
        if (ev.type === 'ball') {
          seqs.push(ev.seq);
        } else if (ev.type === 'replay_complete') {
          clearTimeout(timeout);
          ws.close();
          resolve();
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.deepEqual(seqs, [5, 6, 7]);
  });

  it('Generates exactly 3 highlights asynchronously when an innings concludes (all out)', async () => {
    const sim = getSimulator();
    // Bowl 10 legal wickets to force innings 1 to end
    for (let i = 0; i < 10; i++) {
      await sim.simulateOneBall('demo', { isWicket: true, wicketType: 'bowled' });
    }

    // Wait briefly for background highlight generation
    await new Promise((r) => setTimeout(r, 250));
    const highlights = await getInningsHighlights('demo', 1);
    assert.equal(highlights.length, 3);
    assert.deepEqual(
      highlights.map((h) => h.rankOrder),
      [1, 2, 3]
    );
  });

  it('Paginates replay for more than 1,000 stored balls with zero gaps or duplicates before replay_complete', async () => {
    const TOTAL_BALLS = 1205;
    const matchId = 'che-del';
    const now = new Date().toISOString();

    // Seed 1,205 historical balls directly in the isolated in-memory test DB (no simulator needed)
    await db.withTransaction(async (client) => {
      for (let seq = 1; seq <= TOTAL_BALLS; seq++) {
        const overNumber = Math.floor((seq - 1) / 6) + 1;
        const ballInOver = ((seq - 1) % 6) + 1;
        const overLabel = `${overNumber - 1}.${ballInOver}`;
        await client.query(
          `INSERT INTO balls (
            match_id, seq, cycle_number, innings, over_number, ball_in_over, over_label,
            is_legal, is_free_hit, runs_off_bat, extra_type, extra_runs, total_runs,
            is_wicket, wicket_type, batter_out, striker, non_striker, bowler,
            batting_team_code, bowling_team_code, innings_runs, innings_wickets,
            innings_legal_balls, run_rate, event_label, commentary, commentary_source, created_at
          ) VALUES (
            $1, $2, 1, 1, $3, $4, $5,
            1, 0, 1, NULL, 0, 1,
            0, NULL, NULL, 'Batter A', 'Batter B', 'Bowler X',
            'CHE', 'DEL', $2, 0,
            $2, 6.0, '1', 'Single taken.', 'template', $6
          )`,
          [matchId, seq, overNumber, ballInOver, overLabel, now]
        );
      }
      await client.query(
        `UPDATE matches SET last_seq = $1, updated_at = $2 WHERE id = $3`,
        [TOTAL_BALLS, now, matchId]
      );
    });

    const receivedSeqs: number[] = [];
    let seenReplayComplete = false;
    let ballsAfterReplayComplete = 0;

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${matchId}&since=0`);
    const replayCompleteEvent = await new Promise<
      Extract<RealtimeServerEvent, { type: 'replay_complete' }>
    >((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Paginated WS replay timed out')), 8000);
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString()) as RealtimeServerEvent;
        if (ev.type === 'ball') {
          if (seenReplayComplete) {
            ballsAfterReplayComplete += 1;
          }
          receivedSeqs.push(ev.seq);
        } else if (ev.type === 'replay_complete') {
          seenReplayComplete = true;
          clearTimeout(timeout);
          ws.close();
          resolve(ev);
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.equal(receivedSeqs.length, TOTAL_BALLS);
    assert.equal(ballsAfterReplayComplete, 0);
    for (let i = 0; i < TOTAL_BALLS; i++) {
      assert.equal(receivedSeqs[i], i + 1, `Expected seq ${i + 1} at index ${i}`);
    }
    assert.equal(replayCompleteEvent.replayedCount, TOTAL_BALLS);
    assert.equal(replayCompleteEvent.since, 0);
    assert.equal(replayCompleteEvent.latestSeq, TOTAL_BALLS);
  });
});
