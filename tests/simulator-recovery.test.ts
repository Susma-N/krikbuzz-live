import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { resetBootstrapForTest, ensureBootstrapped } from '../src/server/bootstrap.js';
import { resetConfigCache } from '../src/server/config.js';
import { createInitialMatchState } from '../src/server/cricket/engine.js';
import { getSimulator } from '../src/server/cricket/simulator.js';
import { setDbForTest } from '../src/server/db/index.js';
import { getBallsSince, getMatchById, resetMatchCycle } from '../src/server/db/repository.js';
import { resetSeedFlagForTest } from '../src/server/db/seed.js';
import { SqliteAdapter } from '../src/server/db/sqlite-adapter.js';

async function flushAsync(turns = 10): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe('Demo Simulator Startup Recovery', () => {
  let db: SqliteAdapter;

  beforeEach(async () => {
    process.env.SIMULATOR_ENABLED = 'false';
    process.env.GEMINI_API_KEY = '';
    resetConfigCache();
    resetBootstrapForTest();
    resetSeedFlagForTest();

    db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);
    await ensureBootstrapped({ startSimulator: false });
  });

  afterEach(async () => {
    getSimulator().stopAll();
    await db.close();
    setDbForTest(null);
  });

  async function seedCompletedDemoMatch(opts: {
    cycleNumber: number;
    lastSeq: number;
    simulatorPaused: boolean;
  }) {
    const match = await getMatchById('demo');
    assert.ok(match);
    const state = createInitialMatchState(match.teamHome, match.teamAway);
    state.simulatorPaused = opts.simulatorPaused;
    state.completedAt = new Date().toISOString();
    const now = new Date().toISOString();

    await db.query(
      `INSERT INTO balls (
        match_id, seq, cycle_number, innings, over_number, ball_in_over, over_label,
        is_legal, is_free_hit, runs_off_bat, extra_type, extra_runs, total_runs,
        is_wicket, wicket_type, batter_out, striker, non_striker, bowler,
        batting_team_code, bowling_team_code, innings_runs, innings_wickets,
        innings_legal_balls, run_rate, event_label, commentary, commentary_source, created_at
      ) VALUES (
        'demo', $1, $2, 2, 1, 1, '0.1',
        1, 0, 4, NULL, 0, 4,
        0, NULL, NULL, 'Batter A', 'Batter B', 'Bowler X',
        'BLR', 'MUM', 4, 0,
        1, 24.0, '4', 'Winning boundary.', 'template', $3
      )`,
      [opts.lastSeq, opts.cycleNumber, now]
    );

    await db.query(
      `UPDATE matches
       SET status = 'completed',
           current_innings = 2,
           cycle_number = $1,
           last_seq = $2,
           result_summary = 'Bengaluru Pulse won by 10 wickets',
           state_json = $3,
           updated_at = $4
       WHERE id = 'demo'`,
      [opts.cycleNumber, opts.lastSeq, JSON.stringify(state), now]
    );
  }

  it('schedules restart for an already-completed unpaused demo match and preserves seq & history', async (t) => {
    await seedCompletedDemoMatch({
      cycleNumber: 2,
      lastSeq: 42,
      simulatorPaused: false,
    });

    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

    const sim = getSimulator();
    // Starting twice should not create duplicate intervals or restart timers
    sim.startContinuous('demo', 3000);
    sim.startContinuous('demo', 3000);
    await flushAsync();

    // Still completed before the 12s celebration delay expires
    const beforeDelay = await getMatchById('demo');
    assert.ok(beforeDelay);
    assert.equal(beforeDelay.status, 'completed');
    assert.equal(beforeDelay.cycleNumber, 2);
    assert.equal(beforeDelay.lastSeq, 42);

    // Advance past the 12_000ms restart timer
    t.mock.timers.tick(12_000);
    await flushAsync();

    const afterRestart = await getMatchById('demo');
    assert.ok(afterRestart);
    assert.equal(afterRestart.status, 'live');
    assert.equal(afterRestart.cycleNumber, 3);
    assert.equal(afterRestart.lastSeq, 42);

    // Historical ball record is preserved intact
    const balls = await getBallsSince('demo', 0);
    assert.equal(balls.length, 1);
    assert.equal(balls[0].seq, 42);
    assert.equal(balls[0].cycleNumber, 2);

    // Sanity check: calling resetMatchCycle again continues incrementing cycleNumber monotonically
    const resetAgain = await resetMatchCycle('demo');
    assert.equal(resetAgain.cycleNumber, 4);
    assert.equal(resetAgain.lastSeq, 42);
  });

  it('does not restart or unpause a completed match when simulatorPaused is true', async (t) => {
    await seedCompletedDemoMatch({
      cycleNumber: 5,
      lastSeq: 108,
      simulatorPaused: true,
    });

    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

    const sim = getSimulator();
    sim.startContinuous('demo', 3000);
    await flushAsync();

    // Advance well past the 12s restart window and multiple interval ticks
    t.mock.timers.tick(15_000);
    await flushAsync();

    const afterWait = await getMatchById('demo');
    assert.ok(afterWait);
    assert.equal(afterWait.status, 'completed');
    assert.equal(afterWait.cycleNumber, 5);
    assert.equal(afterWait.lastSeq, 108);
    assert.equal(afterWait.state.simulatorPaused, true);

    const balls = await getBallsSince('demo', 0);
    assert.equal(balls.length, 1);
    assert.equal(balls[0].seq, 108);
  });
});
