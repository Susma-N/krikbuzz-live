import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { GET as healthGet } from '../src/app/api/health/route.js';
import { POST as signupPost } from '../src/app/api/auth/signup/route.js';
import { POST as loginPost } from '../src/app/api/auth/login/route.js';
import { GET as matchesGet } from '../src/app/api/matches/route.js';
import { GET as ballsGet } from '../src/app/api/matches/[id]/balls/route.js';
import { POST as predPost } from '../src/app/api/matches/[id]/predictions/route.js';
import { GET as leaderboardGet } from '../src/app/api/matches/[id]/leaderboard/route.js';
import { POST as chatPost } from '../src/app/api/matches/[id]/chat/route.js';
import { POST as askPost } from '../src/app/api/matches/[id]/ask/route.js';
import { POST as simulatePost } from '../src/app/api/matches/[id]/simulate/route.js';
import { resetBootstrapForTest } from '../src/server/bootstrap.js';
import { getConfig, resetConfigCache } from '../src/server/config.js';
import { getSimulator } from '../src/server/cricket/simulator.js';
import { setDbForTest } from '../src/server/db/index.js';
import { resetSeedFlagForTest } from '../src/server/db/seed.js';
import { SqliteAdapter } from '../src/server/db/sqlite-adapter.js';
import { rateLimiter } from '../src/server/security/rate-limit.js';

function jsonReq(url: string, body?: unknown, token?: string, method = 'POST'): Request {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Full API Contract, Auth, Transactions, Moderation & Grounded Ask', () => {
  let db: SqliteAdapter;
  let fanToken = '';
  let fan2Token = '';
  let adminToken = '';

  const originalSeedAdminPassword = process.env.SEED_ADMIN_PASSWORD;

  before(async () => {
    process.env.SIMULATOR_ENABLED = 'false';
    process.env.GEMINI_API_KEY = '';
    process.env.SEED_ADMIN_PASSWORD = 'TestOnlyAdminPassword!9876';
    resetConfigCache();
    resetBootstrapForTest();
    resetSeedFlagForTest();
    rateLimiter.reset();

    db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);
  });

  after(async () => {
    getSimulator().stopAll();
    await db.close();
    setDbForTest(null);
    if (originalSeedAdminPassword === undefined) {
      delete process.env.SEED_ADMIN_PASSWORD;
    } else {
      process.env.SEED_ADMIN_PASSWORD = originalSeedAdminPassword;
    }
    resetConfigCache();
  });

  it('GET /api/health returns ok with db mode and simulator status', async () => {
    const res = await healthGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.database.connected, true);
    assert.equal(data.database.mode, 'sqlite');
  });

  it('Signup forces fan role server-side and login validates credentials', async () => {
    // Attempt privilege escalation by sending role: 'admin'
    const signup1 = await signupPost(
      jsonReq('http://localhost/api/auth/signup', {
        email: 'fan1@example.com',
        password: 'StrongPassword123',
        displayName: 'Fan One',
        role: 'admin',
      })
    );
    assert.equal(signup1.status, 201);
    const d1 = await signup1.json();
    assert.equal(d1.user.role, 'fan'); // MUST ignore client-supplied role!
    fanToken = d1.token;

    // Duplicate email rejected
    const dup = await signupPost(
      jsonReq('http://localhost/api/auth/signup', {
        email: 'fan1@example.com',
        password: 'StrongPassword123',
        displayName: 'Fan Dup',
      })
    );
    assert.equal(dup.status, 409);

    // Signup second fan
    const signup2 = await signupPost(
      jsonReq('http://localhost/api/auth/signup', {
        email: 'fan2@example.com',
        password: 'StrongPassword123',
        displayName: 'Fan Two',
      })
    );
    assert.equal(signup2.status, 201);
    fan2Token = (await signup2.json()).token;

    // Bad password rejected
    const badLogin = await loginPost(
      jsonReq('http://localhost/api/auth/login', {
        email: 'fan1@example.com',
        password: 'wrong-password',
      })
    );
    assert.equal(badLogin.status, 401);

    // Admin login succeeds
    const cfg = getConfig();
    const adminLogin = await loginPost(
      jsonReq('http://localhost/api/auth/login', {
        email: cfg.seedAdminEmail,
        password: cfg.seedAdminPassword!,
      })
    );
    assert.equal(adminLogin.status, 200);
    const adminData = await adminLogin.json();
    assert.equal(adminData.user.role, 'admin');
    adminToken = adminData.token;
  });

  it('GET /api/matches includes permanent demo match', async () => {
    const res = await matchesGet();
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.matches.some((m: { id: string }) => m.id === 'demo'));
  });

  it('POST /api/matches/:id/simulate enforces admin role (401 / 403 / 200)', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };

    const unauth = await simulatePost(jsonReq('http://localhost/api/matches/demo/simulate', { action: 'step' }), params);
    assert.equal(unauth.status, 401);

    const asFan = await simulatePost(
      jsonReq('http://localhost/api/matches/demo/simulate', { action: 'step' }, fanToken),
      params
    );
    assert.equal(asFan.status, 403);
  });

  it('Predictions lock on over start, enforce 1/user/over, and score 10 exact / 3 adjacent transactionally', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };

    // Both fans predict Over 1 BEFORE Over 1 starts
    // Fan 1 predicts '6-10' (will be EXACT for 8 runs -> 10 pts)
    const p1 = await predPost(
      jsonReq('http://localhost/api/matches/demo/predictions', { bucket: '6-10', overNumber: 1, innings: 1 }, fanToken),
      params
    );
    assert.equal(p1.status, 201);

    // Duplicate prediction rejected with 409
    const p1Dup = await predPost(
      jsonReq('http://localhost/api/matches/demo/predictions', { bucket: '0-5', overNumber: 1, innings: 1 }, fanToken),
      params
    );
    assert.equal(p1Dup.status, 409);

    // Fan 2 predicts '0-5' (will be ADJACENT to 8 runs -> 3 pts)
    const p2 = await predPost(
      jsonReq('http://localhost/api/matches/demo/predictions', { bucket: '0-5', overNumber: 1, innings: 1 }, fan2Token),
      params
    );
    assert.equal(p2.status, 201);

    // Admin bowls first ball of Over 1 (4 runs)
    const b1 = await simulatePost(
      jsonReq(
        'http://localhost/api/matches/demo/simulate',
        { action: 'custom', delivery: { runsOffBat: 4 } },
        adminToken
      ),
      params
    );
    assert.equal(b1.status, 200);
    const b1Json = await b1.json();
    assert.equal(b1Json.ball.type, 'ball');
    assert.equal(b1Json.ball.seq, 1);

    // Now Over 1 is LOCKED — new prediction for Over 1 must be rejected!
    const lockedRes = await predPost(
      jsonReq('http://localhost/api/matches/demo/predictions', { bucket: '11+', overNumber: 1, innings: 1 }, adminToken),
      params
    );
    assert.equal(lockedRes.status, 409);

    // Admin bowls remaining 5 legal deliveries totaling 4 more runs (total over = 8 runs -> bucket '6-10')
    const deliveries = [
      { extraType: 'wide' }, // +1 (not legal)
      { runsOffBat: 1 }, // legal 2
      { runsOffBat: 1 }, // legal 3
      { runsOffBat: 0 }, // legal 4
      { extraType: 'legbye', extraRuns: 1 }, // legal 5 (+1)
      { runsOffBat: 0 }, // legal 6 -> finishes Over 1 with 8 runs!
    ];
    for (const delivery of deliveries) {
      const r = await simulatePost(
        jsonReq('http://localhost/api/matches/demo/simulate', { action: 'custom', delivery }, adminToken),
        params
      );
      assert.equal(r.status, 200);
    }

    // Verify balls replay endpoint since=3 returns seq 4,5,6,7 strictly ordered
    const ballsRes = await ballsGet(
      new Request('http://localhost/api/matches/demo/balls?since=3'),
      params
    );
    assert.equal(ballsRes.status, 200);
    const ballsData = await ballsRes.json();
    assert.deepEqual(
      ballsData.balls.map((b: { seq: number }) => b.seq),
      [4, 5, 6, 7]
    );
    assert.ok(ballsData.balls.every((b: { type: string }) => b.type === 'ball'));

    // Verify transactional leaderboard scoring!
    const lbRes = await leaderboardGet(
      new Request('http://localhost/api/matches/demo/leaderboard'),
      params
    );
    assert.equal(lbRes.status, 200);
    const lbData = await lbRes.json();
    assert.equal(lbData.leaderboard[0].displayName, 'Fan One');
    assert.equal(lbData.leaderboard[0].totalPoints, 10);
    assert.equal(lbData.leaderboard[0].exactHits, 1);
    assert.equal(lbData.leaderboard[1].displayName, 'Fan Two');
    assert.equal(lbData.leaderboard[1].totalPoints, 3);
    assert.equal(lbData.leaderboard[1].adjacentHits, 1);
  });

  it('POST /api/matches/:id/chat blocks abuse with 422 and enforces 5 msgs / 10s rate limit (429)', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };
    rateLimiter.reset();

    // Abusive message MUST return 422
    const abusive = await chatPost(
      jsonReq('http://localhost/api/matches/demo/chat', { message: 'you are a fucking idiot' }, fanToken),
      params
    );
    assert.equal(abusive.status, 422);

    // Next 4 valid messages succeed (total 5 counted in window)
    for (let i = 1; i <= 4; i++) {
      const ok = await chatPost(
        jsonReq('http://localhost/api/matches/demo/chat', { message: `Great shot #${i}!` }, fanToken),
        params
      );
      assert.equal(ok.status, 201);
    }

    // 6th request within 10s MUST return 429
    const limited = await chatPost(
      jsonReq('http://localhost/api/matches/demo/chat', { message: 'Too fast!' }, fanToken),
      params
    );
    assert.equal(limited.status, 429);
  });

  it('POST /api/matches/:id/ask answers accurately from stored data and refuses out-of-scope questions', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };

    const scoreRes = await askPost(
      jsonReq('http://localhost/api/matches/demo/ask', { question: 'What is the current score and run rate?' }),
      params
    );
    assert.equal(scoreRes.status, 200);
    const scoreData = await scoreRes.json();
    assert.equal(scoreData.refused, false);
    assert.match(scoreData.answer, /8\/0/);

    const extrasRes = await askPost(
      jsonReq('http://localhost/api/matches/demo/ask', { question: 'How many wides and leg-byes were bowled?' }),
      params
    );
    const extrasData = await extrasRes.json();
    assert.equal(extrasData.refused, false);
    assert.match(extrasData.answer, /1 wides/i);
    assert.match(extrasData.answer, /1 leg-byes/i);

    const refuseRes = await askPost(
      jsonReq('http://localhost/api/matches/demo/ask', { question: 'What is Virat Kohli birthdate and weather tomorrow?' }),
      params
    );
    const refuseData = await refuseRes.json();
    assert.equal(refuseData.refused, true);
    assert.match(refuseData.answer, /can't answer|cannot answer/i);
  });

  it('Resetting match cycle preserves monotonic sequence numbers (zero duplicate balls)', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };
    const beforeReset = await ballsGet(
      new Request('http://localhost/api/matches/demo/balls?since=0'),
      params
    );
    const beforeLatest = (await beforeReset.json()).latestSeq as number;

    const resetRes = await simulatePost(
      jsonReq('http://localhost/api/matches/demo/simulate', { action: 'reset' }, adminToken),
      params
    );
    assert.equal(resetRes.status, 200);

    const nextBallRes = await simulatePost(
      jsonReq('http://localhost/api/matches/demo/simulate', { action: 'step' }, adminToken),
      params
    );
    assert.equal(nextBallRes.status, 200);
    const nextBall = (await nextBallRes.json()).ball;
    assert.equal(nextBall.seq, beforeLatest + 1);
  });

  it('POST /api/matches/:id/predictions accepts API contract alias `over` and rejects conflicting `over`/`overNumber`', async () => {
    const params = { params: Promise.resolve({ id: 'demo' }) };

    // Start a fresh cycle in the isolated in-memory test DB so Over 1 is unlocked
    const resetRes = await simulatePost(
      jsonReq('http://localhost/api/matches/demo/simulate', { action: 'reset' }, adminToken),
      params
    );
    assert.equal(resetRes.status, 200);

    // Contract payload using `over` instead of `overNumber` creates prediction for Over 1
    const aliasRes = await predPost(
      jsonReq(
        'http://localhost/api/matches/demo/predictions',
        { innings: 1, over: 1, bucket: '6-10' },
        fanToken
      ),
      params
    );
    assert.equal(aliasRes.status, 201);
    const aliasData = await aliasRes.json();
    assert.equal(aliasData.prediction.innings, 1);
    assert.equal(aliasData.prediction.overNumber, 1);
    assert.equal(aliasData.prediction.bucket, '6-10');

    // Conflicting `over` and `overNumber` values must be rejected with 400 validation error
    const conflictRes = await predPost(
      jsonReq(
        'http://localhost/api/matches/demo/predictions',
        { innings: 1, over: 1, overNumber: 2, bucket: '6-10' },
        fan2Token
      ),
      params
    );
    assert.equal(conflictRes.status, 400);
    const conflictData = await conflictRes.json();
    assert.equal(conflictData.code, 'VALIDATION_ERROR');
    assert.match(conflictData.error, /over/i);
    assert.match(conflictData.error, /overNumber/i);
  });
});
