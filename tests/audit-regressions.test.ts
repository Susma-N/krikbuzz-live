import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { askTheMatch } from '../src/server/ai/ask.js';
import { resetConfigCache } from '../src/server/config.js';
import { applyDelivery, createInitialMatchState } from '../src/server/cricket/engine.js';
import { hashPassword } from '../src/server/auth/password.js';
import { setDbForTest } from '../src/server/db/index.js';
import { resetBootstrapForTest, ensureBootstrapped } from '../src/server/bootstrap.js';
import {
  AppError,
  createPrediction,
  createUser,
  getMatchById,
} from '../src/server/db/repository.js';
import { resetSeedFlagForTest } from '../src/server/db/seed.js';
import { SqliteAdapter } from '../src/server/db/sqlite-adapter.js';
import type { BallEvent, MatchSummary } from '../src/lib/types.js';

const HOME = { code: 'MUM', name: 'Mumbai Blaze', color: '#00E5FF' };
const AWAY = { code: 'BLR', name: 'Bengaluru Pulse', color: '#FF3B5C' };

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_GEMINI_KEY = process.env.GEMINI_API_KEY;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  if (ORIGINAL_GEMINI_KEY === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = ORIGINAL_GEMINI_KEY;
  }
  resetConfigCache();
});

describe('Audit Regressions', () => {
  it('counts WD+W (stumped/run out on wide) inside overWickets', () => {
    let state = createInitialMatchState(HOME, AWAY);
    // Wide + stumped (WD+W) — does NOT increment legal balls, DOES increment wickets & overWickets
    let res = applyDelivery('demo', 1, 20, 1, state, {
      extraType: 'wide',
      isWicket: true,
      wicketType: 'stumped',
    });
    assert.equal(res.ball.eventLabel, 'WD+W');
    assert.equal(res.ball.isWicket, true);
    assert.equal(res.ball.isLegal, false);
    assert.equal(res.nextState.innings1.wickets, 1);
    assert.equal(res.nextState.innings1.legalBalls, 0);
    state = res.nextState;

    // Complete 6 legal dots to close Over 1
    for (let i = 0; i < 6; i++) {
      res = applyDelivery('demo', 1, 20, 1, state, { runsOffBat: 0 });
      state = res.nextState;
    }
    assert.ok(res.overCompleted);
    assert.equal(res.overCompleted.wickets, 1);
    assert.equal(res.overCompleted.runs, 1);
  });

  it('Ask the Match returns exact stored player stats and falls back if Gemini omits boolean refused', async () => {
    let state = createInitialMatchState(HOME, AWAY);
    const opener = state.striker;
    const r = applyDelivery('demo', 1, 20, 1, state, { runsOffBat: 4 });
    state = r.nextState;

    const match: MatchSummary = {
      id: 'demo',
      title: 'Mumbai Blaze vs Bengaluru Pulse',
      shortTitle: 'MUM vs BLR',
      venue: 'Wankhede Night Arena',
      city: 'Mumbai',
      format: 'T20',
      oversLimit: 20,
      status: 'live',
      teamHome: HOME,
      teamAway: AWAY,
      tossSummary: 'Mumbai won toss',
      currentInnings: 1,
      cycleNumber: 1,
      lastSeq: 1,
      resultSummary: null,
      state,
      updatedAt: new Date().toISOString(),
    };
    const balls: BallEvent[] = [
      {
        ...r.ball,
        seq: 1,
        commentary: 'Cracking four!',
        commentarySource: 'template',
        createdAt: new Date().toISOString(),
      },
    ];

    delete process.env.GEMINI_API_KEY;
    resetConfigCache();
    const playerAns = await askTheMatch(`How many runs did ${opener} score?`, match, balls, []);
    assert.equal(playerAns.refused, false);
    assert.match(playerAns.answer, new RegExp(opener));
    assert.match(playerAns.answer, /4 runs off 1 balls/);

    // Invalid Gemini schema (missing boolean `refused`) must fall back to local grounded responder
    process.env.GEMINI_API_KEY = 'fake-test-key';
    resetConfigCache();
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"answer":"Invented 999 runs","evidence":[]}' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const fallbackAns = await askTheMatch(`How many runs did ${opener} score?`, match, balls, []);
    assert.equal(fallbackAns.source, 'local-grounded');
    assert.doesNotMatch(fallbackAns.answer, /999/);
    assert.match(fallbackAns.answer, /4 runs off 1 balls/);
  });

  it('concurrent duplicate predictions resolve cleanly as 409 DUPLICATE_PREDICTION', async () => {
    process.env.SIMULATOR_ENABLED = 'false';
    resetConfigCache();
    resetBootstrapForTest();
    resetSeedFlagForTest();

    const db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);
    await ensureBootstrapped({ startSimulator: false });

    try {
      const hash = await hashPassword('SafePass123!');
      const user = await createUser({
        email: 'race-test@example.com',
        displayName: 'Race Tester',
        passwordHash: hash,
      });
      const demo = await getMatchById('demo');
      assert.ok(demo);

      const results = await Promise.allSettled([
        createPrediction({ matchId: 'demo', userId: user.id, bucket: '0-5', innings: 1, overNumber: 1 }),
        createPrediction({ matchId: 'demo', userId: user.id, bucket: '11+', innings: 1, overNumber: 1 }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      const err = (rejected[0] as PromiseRejectedResult).reason;
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 409);
      assert.equal(err.code, 'DUPLICATE_PREDICTION');
    } finally {
      await db.close();
      setDbForTest(null);
    }
  });
});
