import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyDelivery,
  bucketForRuns,
  createInitialMatchState,
  formatOvers,
  scorePredictionBucket,
} from '../src/server/cricket/engine.js';

const HOME = { code: 'MUM', name: 'Mumbai Blaze', color: '#00E5FF' };
const AWAY = { code: 'BLR', name: 'Bengaluru Pulse', color: '#FF3B5C' };

describe('Cricket Scoring Engine', () => {
  it('handles wides, no-balls, byes, leg-byes accurately without breaking legal ball count', () => {
    let state = createInitialMatchState(HOME, AWAY);
    const opener1 = state.striker;
    const opener2 = state.nonStriker;

    // 1. Wide: +1 run, NOT a legal ball, extra wides=1, bowler charged
    let res = applyDelivery('demo', 1, 20, 1, state, { extraType: 'wide', extraRuns: 0 });
    assert.equal(res.ball.isLegal, false);
    assert.equal(res.ball.totalRuns, 1);
    assert.equal(res.ball.eventLabel, 'WD');
    assert.equal(res.nextState.innings1.runs, 1);
    assert.equal(res.nextState.innings1.legalBalls, 0);
    assert.equal(res.nextState.innings1.extras.wides, 1);
    assert.equal(res.nextState.striker, opener1);
    state = res.nextState;

    // 2. No-ball + 4 off bat: +5 runs, NOT legal, next ball is free hit!
    res = applyDelivery('demo', 1, 20, 1, state, { extraType: 'noball', runsOffBat: 4 });
    assert.equal(res.ball.isLegal, false);
    assert.equal(res.ball.totalRuns, 5);
    assert.equal(res.ball.eventLabel, 'NB+4');
    assert.equal(res.nextState.innings1.runs, 6);
    assert.equal(res.nextState.innings1.legalBalls, 0);
    assert.equal(res.nextState.innings1.extras.noBalls, 1);
    assert.equal(res.nextState.freeHitNext, true);
    state = res.nextState;

    // 3. Free hit delivery: attempted 'bowled' wicket must be disallowed!
    res = applyDelivery('demo', 1, 20, 1, state, { isWicket: true, wicketType: 'bowled', runsOffBat: 0 });
    assert.equal(res.ball.isFreeHit, true);
    assert.equal(res.ball.isWicket, false);
    assert.equal(res.ball.isLegal, true);
    assert.equal(res.nextState.innings1.wickets, 0);
    assert.equal(res.nextState.innings1.legalBalls, 1);
    assert.equal(res.nextState.freeHitNext, false);
    state = res.nextState;

    // 4. Bye (2 runs): legal ball, NOT charged to bowler, strike stays (even)
    res = applyDelivery('demo', 1, 20, 1, state, { extraType: 'bye', extraRuns: 2 });
    assert.equal(res.ball.isLegal, true);
    assert.equal(res.ball.eventLabel, '2B');
    assert.equal(res.nextState.innings1.runs, 8);
    assert.equal(res.nextState.innings1.extras.byes, 2);
    assert.equal(res.nextState.innings1.legalBalls, 2);
    assert.equal(res.nextState.innings1.bowlers[0].runs, 6); // only WD(1) + NB(1)+4
    state = res.nextState;

    // 5. Leg-bye (1 run): legal ball, NOT charged to bowler, strike rotates (odd!)
    res = applyDelivery('demo', 1, 20, 1, state, { extraType: 'legbye', extraRuns: 1 });
    assert.equal(res.ball.isLegal, true);
    assert.equal(res.ball.eventLabel, '1LB');
    assert.equal(res.nextState.innings1.runs, 9);
    assert.equal(res.nextState.innings1.extras.legByes, 1);
    assert.equal(res.nextState.innings1.legalBalls, 3);
    assert.equal(res.nextState.innings1.bowlers[0].runs, 6);
    assert.equal(res.nextState.striker, opener2); // rotated!
  });

  it('transitions overs, swaps strike, rotates bowlers, and triggers innings break', () => {
    let state = createInitialMatchState(HOME, AWAY);
    const firstBowler = state.bowler;
    let res;
    // Play 6 legal singles (1-over match)
    for (let i = 0; i < 6; i++) {
      res = applyDelivery('demo', 1, 1, 1, state, { runsOffBat: 1 });
      state = res.nextState;
    }
    assert.equal(state.innings1.overs, '1.0');
    assert.equal(state.innings1.runs, 6);
    assert.equal(state.innings1.runRate, 6);
    assert.equal(res!.overCompleted?.runs, 6);
    assert.equal(res!.inningsEnded?.innings, 1);
    assert.equal(res!.matchStatus, 'innings_break');
    assert.equal(res!.currentInnings, 2);
    assert.equal(state.target, 7);

    // Start innings 2 and chase target with a 6 + 1
    const chase1 = applyDelivery('demo', 1, 1, 2, state, { runsOffBat: 6 });
    assert.equal(chase1.ball.innings, 2);
    assert.equal(chase1.nextState.runsNeeded, 1);
    const chase2 = applyDelivery('demo', 1, 1, 2, chase1.nextState, { runsOffBat: 1 });
    assert.equal(chase2.matchCompleted, true);
    assert.equal(chase2.matchStatus, 'completed');
    assert.match(chase2.resultSummary ?? '', /Bengaluru Pulse won by 10 wickets/);
    assert.notEqual(firstBowler, chase2.nextState.bowler);
  });

  it('formats overs and scores prediction buckets accurately (10 exact / 3 adjacent / 0 miss)', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(13), '2.1');

    assert.equal(bucketForRuns(0), '0-5');
    assert.equal(bucketForRuns(5), '0-5');
    assert.equal(bucketForRuns(6), '6-10');
    assert.equal(bucketForRuns(10), '6-10');
    assert.equal(bucketForRuns(11), '11+');

    assert.equal(scorePredictionBucket('0-5', '0-5'), 10);
    assert.equal(scorePredictionBucket('6-10', '6-10'), 10);
    assert.equal(scorePredictionBucket('11+', '11+'), 10);
    assert.equal(scorePredictionBucket('0-5', '6-10'), 3);
    assert.equal(scorePredictionBucket('6-10', '11+'), 3);
    assert.equal(scorePredictionBucket('0-5', '11+'), 0);
    assert.equal(scorePredictionBucket('11+', '0-5'), 0);
  });
});
