import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  ExtraType,
  InningsSnapshot,
  MatchRuntimeState,
  PredictionBucket,
  TeamInfo,
} from '../../lib/types.js';
import { getSquad } from './teams.js';

export const WICKET_TYPES = [
  'bowled',
  'caught',
  'lbw',
  'run out',
  'stumped',
] as const;

export type WicketType = (typeof WICKET_TYPES)[number];

export interface DeliveryInput {
  runsOffBat?: number;
  extraType?: ExtraType | null;
  extraRuns?: number; // Additional runs on top of the 1-run penalty for WD/NB, or total runs for B/LB
  isWicket?: boolean;
  wicketType?: WicketType | string | null;
  runOutNonStriker?: boolean;
}

export interface EngineApplyResult {
  nextState: MatchRuntimeState;
  currentInnings: 1 | 2;
  matchStatus: 'live' | 'innings_break' | 'completed';
  resultSummary: string | null;
  ball: Omit<BallEvent, 'id' | 'seq' | 'commentary' | 'commentarySource' | 'createdAt' | 'match'>;
  overCompleted: {
    innings: 1 | 2;
    overNumber: number;
    runs: number;
    wickets: number;
  } | null;
  inningsEnded: {
    innings: 1 | 2;
    reason: string;
  } | null;
  matchCompleted: boolean;
}

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actual: PredictionBucket
): number {
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function makeBatter(name: string): BatterStats {
  return {
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
  };
}

function makeBowler(name: string): BowlerStats {
  return {
    name,
    legalBalls: 0,
    overs: '0.0',
    maidens: 0,
    runs: 0,
    wickets: 0,
    wides: 0,
    noBalls: 0,
    economy: 0,
  };
}

function createInningsSnapshot(
  innings: 1 | 2,
  battingTeam: TeamInfo,
  bowlingTeam: TeamInfo
): InningsSnapshot {
  const battingSquad = getSquad(battingTeam.code, battingTeam);
  const bowlingSquad = getSquad(bowlingTeam.code, bowlingTeam);
  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: {
      wides: 0,
      noBalls: 0,
      byes: 0,
      legByes: 0,
      total: 0,
    },
    fours: 0,
    sixes: 0,
    batters: [makeBatter(battingSquad.batters[0]), makeBatter(battingSquad.batters[1])],
    bowlers: [makeBowler(bowlingSquad.bowlers[0])],
    currentOverRuns: 0,
    isCompleted: false,
  };
}

export function createInitialMatchState(
  teamHome: TeamInfo,
  teamAway: TeamInfo
): MatchRuntimeState {
  const battingSquad = getSquad(teamHome.code, teamHome);
  const bowlingSquad = getSquad(teamAway.code, teamAway);

  return {
    striker: battingSquad.batters[0],
    nonStriker: battingSquad.batters[1],
    bowler: bowlingSquad.bowlers[0],
    lastBowler: null,
    battingOrderIndex: 1,
    bowlerIndex: 0,
    freeHitNext: false,
    target: null,
    requiredRunRate: null,
    runsNeeded: null,
    ballsRemaining: null,
    innings1: createInningsSnapshot(1, teamHome, teamAway),
    innings2: null,
    currentOverBalls: [],
    overTotals: [],
    simulatorPaused: false,
    completedAt: null,
    nextCycleAt: null,
  };
}

function ensureBatter(innings: InningsSnapshot, name: string): BatterStats {
  let batter = innings.batters.find((b) => b.name === name);
  if (!batter) {
    batter = makeBatter(name);
    innings.batters.push(batter);
  }
  return batter;
}

function ensureBowler(innings: InningsSnapshot, name: string): BowlerStats {
  let bowler = innings.bowlers.find((b) => b.name === name);
  if (!bowler) {
    bowler = makeBowler(name);
    innings.bowlers.push(bowler);
  }
  return bowler;
}

function buildEventLabel(
  isWicket: boolean,
  extraType: ExtraType | null,
  runsOffBat: number,
  extraRuns: number
): string {
  if (isWicket) {
    if (extraType === 'noball') return 'NB+W';
    if (extraType === 'wide') return 'WD+W';
    if (runsOffBat > 0) return `${runsOffBat}+W`;
    return 'W';
  }
  if (extraType === 'wide') return extraRuns > 0 ? `WD+${extraRuns}` : 'WD';
  if (extraType === 'noball') {
    const batPart = runsOffBat > 0 ? `+${runsOffBat}` : '';
    const extraPart = extraRuns > 0 ? `+${extraRuns}` : '';
    return `NB${batPart}${extraPart}`;
  }
  if (extraType === 'bye') return `${extraRuns}B`;
  if (extraType === 'legbye') return `${extraRuns}LB`;
  return String(runsOffBat);
}

/**
 * Pure, immutable cricket scoring engine.
 * Applies a single delivery to the current state and returns the updated state
 * plus the normalized BallEvent payload, over completion, and innings/match transition flags.
 */
export function applyDelivery(
  matchId: string,
  cycleNumber: number,
  oversLimit: number,
  currentInningsNum: 1 | 2,
  prevState: MatchRuntimeState,
  input: DeliveryInput
): EngineApplyResult {
  const state: MatchRuntimeState = structuredClone(prevState);

  // If innings 1 is completed and innings 2 hasn't started yet, initialize innings 2 automatically
  if (currentInningsNum === 1 && state.innings1.isCompleted) {
    currentInningsNum = 2;
  }
  if (currentInningsNum === 2 && !state.innings2) {
    const homeTeam = state.innings1.battingTeam;
    const awayTeam = state.innings1.bowlingTeam;
    const bowlingSquad = getSquad(homeTeam.code, homeTeam);
    const battingSquad = getSquad(awayTeam.code, awayTeam);
    state.innings2 = createInningsSnapshot(2, awayTeam, homeTeam);
    state.striker = battingSquad.batters[0];
    state.nonStriker = battingSquad.batters[1];
    state.bowler = bowlingSquad.bowlers[0];
    state.lastBowler = null;
    state.battingOrderIndex = 1;
    state.bowlerIndex = 0;
    state.freeHitNext = false;
    state.target = state.innings1.runs + 1;
    state.currentOverBalls = [];
  }

  const innings = currentInningsNum === 1 ? state.innings1 : state.innings2!;
  const battingSquad = getSquad(innings.battingTeam.code, innings.battingTeam);
  const bowlingSquad = getSquad(innings.bowlingTeam.code, innings.bowlingTeam);

  const isFreeHit = state.freeHitNext;
  const extraType: ExtraType | null = input.extraType ?? null;
  let runsOffBat = Math.max(0, Math.floor(input.runsOffBat ?? 0));
  let extraRuns = Math.max(0, Math.floor(input.extraRuns ?? 0));

  // Enforce legal cricket normalization
  let isLegal = true;
  let totalRuns = 0;
  let penaltyRuns = 0;
  let bowlerRuns = 0;
  let countBallFaced = false;
  let runningRunsForStrike = 0;

  if (extraType === 'wide') {
    isLegal = false;
    runsOffBat = 0; // Cannot score off the bat on a wide
    penaltyRuns = 1;
    totalRuns = penaltyRuns + extraRuns;
    bowlerRuns = totalRuns;
    innings.extras.wides += totalRuns;
    innings.extras.total += totalRuns;
    runningRunsForStrike = extraRuns;
  } else if (extraType === 'noball') {
    isLegal = false;
    penaltyRuns = 1;
    totalRuns = penaltyRuns + runsOffBat + extraRuns;
    bowlerRuns = penaltyRuns + runsOffBat;
    innings.extras.noBalls += penaltyRuns;
    if (extraRuns > 0) {
      innings.extras.byes += extraRuns;
    }
    innings.extras.total += penaltyRuns + extraRuns;
    countBallFaced = true;
    runningRunsForStrike = runsOffBat + extraRuns;
  } else if (extraType === 'bye') {
    isLegal = true;
    runsOffBat = 0;
    if (extraRuns === 0) extraRuns = 1;
    totalRuns = extraRuns;
    bowlerRuns = 0; // Byes are not charged to the bowler
    innings.extras.byes += extraRuns;
    innings.extras.total += extraRuns;
    countBallFaced = true;
    runningRunsForStrike = extraRuns;
  } else if (extraType === 'legbye') {
    isLegal = true;
    runsOffBat = 0;
    if (extraRuns === 0) extraRuns = 1;
    totalRuns = extraRuns;
    bowlerRuns = 0; // Leg-byes are not charged to the bowler
    innings.extras.legByes += extraRuns;
    innings.extras.total += extraRuns;
    countBallFaced = true;
    runningRunsForStrike = extraRuns;
  } else {
    isLegal = true;
    extraRuns = 0;
    totalRuns = runsOffBat;
    bowlerRuns = runsOffBat;
    countBallFaced = true;
    runningRunsForStrike = runsOffBat;
  }

  // Wicket legality enforcement (on free hit / no-ball, only run-out is valid; on wide, stumped/run out)
  let isWicket = Boolean(input.isWicket) && innings.wickets < 10;
  let wicketType: string | null = isWicket ? input.wicketType || 'caught' : null;
  if (isWicket && (isFreeHit || extraType === 'noball') && wicketType !== 'run out') {
    isWicket = false;
    wicketType = null;
  }
  if (isWicket && extraType === 'wide' && wicketType !== 'stumped' && wicketType !== 'run out') {
    wicketType = 'stumped';
  }

  const strikerName = state.striker;
  const nonStrikerName = state.nonStriker;
  const bowlerName = state.bowler;

  const overNumber = Math.floor(innings.legalBalls / 6) + 1;
  const nextLegalBalls = isLegal ? innings.legalBalls + 1 : innings.legalBalls;
  const ballInOver = isLegal ? ((nextLegalBalls - 1) % 6) + 1 : innings.legalBalls % 6;
  const overLabel = isLegal
    ? `${Math.floor((nextLegalBalls - 1) / 6)}.${ballInOver}`
    : `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`;

  // Update innings totals
  innings.runs += totalRuns;
  innings.legalBalls = nextLegalBalls;
  innings.overs = formatOvers(innings.legalBalls);
  innings.runRate = computeRunRate(innings.runs, innings.legalBalls);
  innings.currentOverRuns += totalRuns;

  if (runsOffBat === 4) innings.fours += 1;
  if (runsOffBat === 6) innings.sixes += 1;

  // Update batter stats
  const strikerStats = ensureBatter(innings, strikerName);
  if (countBallFaced) strikerStats.balls += 1;
  strikerStats.runs += runsOffBat;
  if (runsOffBat === 4) strikerStats.fours += 1;
  if (runsOffBat === 6) strikerStats.sixes += 1;
  strikerStats.strikeRate =
    strikerStats.balls > 0
      ? Number(((strikerStats.runs * 100) / strikerStats.balls).toFixed(1))
      : 0;

  // Update bowler stats
  const bowlerStats = ensureBowler(innings, bowlerName);
  if (isLegal) bowlerStats.legalBalls += 1;
  bowlerStats.overs = formatOvers(bowlerStats.legalBalls);
  bowlerStats.runs += bowlerRuns;
  if (extraType === 'wide') bowlerStats.wides += 1;
  if (extraType === 'noball') bowlerStats.noBalls += 1;
  if (isWicket && wicketType !== 'run out') {
    bowlerStats.wickets += 1;
  }
  bowlerStats.economy =
    bowlerStats.legalBalls > 0
      ? Number(((bowlerStats.runs * 6) / bowlerStats.legalBalls).toFixed(2))
      : bowlerStats.runs > 0
        ? bowlerStats.runs * 6
        : 0;

  // Handle wicket dismissal & next batter
  let batterOut: string | null = null;
  if (isWicket) {
    innings.wickets += 1;
    const outIsNonStriker = Boolean(input.runOutNonStriker && wicketType === 'run out');
    batterOut = outIsNonStriker ? nonStrikerName : strikerName;
    const outStats = ensureBatter(innings, batterOut);
    outStats.isOut = true;
    outStats.dismissal =
      wicketType === 'run out'
        ? 'run out'
        : wicketType === 'bowled'
          ? `b ${bowlerName}`
          : wicketType === 'lbw'
            ? `lbw b ${bowlerName}`
            : wicketType === 'stumped'
              ? `st b ${bowlerName}`
              : `c & b ${bowlerName}`;

    // Rotate strike for odd runs completed before bringing in new batter
    if (runningRunsForStrike % 2 === 1) {
      const tmp = state.striker;
      state.striker = state.nonStriker;
      state.nonStriker = tmp;
    }

    if (innings.wickets < 10) {
      state.battingOrderIndex += 1;
      const nextBatter =
        battingSquad.batters[state.battingOrderIndex] ??
        `${innings.battingTeam.code} Batter ${state.battingOrderIndex + 1}`;
      ensureBatter(innings, nextBatter);
      if (state.striker === batterOut) {
        state.striker = nextBatter;
      } else {
        state.nonStriker = nextBatter;
      }
    }
  } else {
    // Rotate strike on odd completed running runs (boundaries 4 & 6 do NOT rotate strike)
    if (runningRunsForStrike % 2 === 1) {
      const tmp = state.striker;
      state.striker = state.nonStriker;
      state.nonStriker = tmp;
    }
  }

  // Free hit rules: no-ball sets next delivery as a free hit; extras on a free hit keep the free hit alive!
  if (extraType === 'noball') {
    state.freeHitNext = true;
  } else if (isFreeHit && !isLegal) {
    state.freeHitNext = true;
  } else {
    state.freeHitNext = false;
  }

  const eventLabel = buildEventLabel(isWicket, extraType, runsOffBat, extraRuns);
  state.currentOverBalls.push(eventLabel);

  // Track over completion
  let overCompleted: EngineApplyResult['overCompleted'] = null;
  const maxBalls = oversLimit * 6;
  const isEndOfOver = isLegal && innings.legalBalls % 6 === 0;
  const targetReached =
    currentInningsNum === 2 && state.target !== null && innings.runs >= state.target;
  const allOut = innings.wickets >= 10;
  const oversExhausted = innings.legalBalls >= maxBalls;
  const isInningsDone = targetReached || allOut || oversExhausted;

  if (isEndOfOver) {
    const overRuns = innings.currentOverRuns;
    const overWickets = state.currentOverBalls.filter((b) => b === 'W' || b.endsWith('+W')).length;
    if (overRuns === 0) bowlerStats.maidens += 1;

    overCompleted = {
      innings: currentInningsNum,
      overNumber,
      runs: overRuns,
      wickets: overWickets,
    };
    state.overTotals.push(overCompleted);
    innings.currentOverRuns = 0;
    state.currentOverBalls = [];

    if (!isInningsDone) {
      // End of over: swap strike and rotate bowler
      const tmp = state.striker;
      state.striker = state.nonStriker;
      state.nonStriker = tmp;

      state.lastBowler = state.bowler;
      state.bowlerIndex = (state.bowlerIndex + 1) % bowlingSquad.bowlers.length;
      if (bowlingSquad.bowlers[state.bowlerIndex] === state.lastBowler) {
        state.bowlerIndex = (state.bowlerIndex + 1) % bowlingSquad.bowlers.length;
      }
      state.bowler = bowlingSquad.bowlers[state.bowlerIndex];
      ensureBowler(innings, state.bowler);
    }
  } else if (isInningsDone) {
    // Score partial final over so pending predictions for the final over settle cleanly
    const overRuns = innings.currentOverRuns;
    const overWickets = state.currentOverBalls.filter((b) => b === 'W' || b.endsWith('+W')).length;
    if (overRuns > 0 || innings.legalBalls > (overNumber - 1) * 6) {
      overCompleted = {
        innings: currentInningsNum,
        overNumber,
        runs: overRuns,
        wickets: overWickets,
      };
      state.overTotals.push(overCompleted);
    }
  }

  // Update chase metrics during innings 2
  if (currentInningsNum === 2 && state.target !== null) {
    state.runsNeeded = Math.max(0, state.target - innings.runs);
    state.ballsRemaining = Math.max(0, maxBalls - innings.legalBalls);
    state.requiredRunRate =
      state.ballsRemaining > 0 && state.runsNeeded > 0
        ? Number(((state.runsNeeded * 6) / state.ballsRemaining).toFixed(2))
        : 0;
  }

  let matchStatus: EngineApplyResult['matchStatus'] = 'live';
  let inningsEnded: EngineApplyResult['inningsEnded'] = null;
  let matchCompleted = false;
  let resultSummary: string | null = null;
  let nextInningsNum: 1 | 2 = currentInningsNum;

  if (isInningsDone) {
    const reason = targetReached
      ? `${innings.battingTeam.name} chased the target!`
      : allOut
        ? `${innings.battingTeam.name} bowled out`
        : `Completed ${oversLimit} overs`;
    innings.isCompleted = true;
    innings.completedReason = reason;
    inningsEnded = { innings: currentInningsNum, reason };

    if (currentInningsNum === 1) {
      state.target = innings.runs + 1;
      state.runsNeeded = state.target;
      state.ballsRemaining = maxBalls;
      state.requiredRunRate = computeRunRate(state.target, maxBalls);
      matchStatus = 'innings_break';
      nextInningsNum = 2;
    } else {
      matchStatus = 'completed';
      matchCompleted = true;
      state.completedAt = new Date().toISOString();
      const first = state.innings1;
      const second = state.innings2!;
      if (second.runs > first.runs) {
        const wicketsLeft = Math.max(1, 10 - second.wickets);
        resultSummary = `${second.battingTeam.name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
      } else if (first.runs > second.runs) {
        const runMargin = first.runs - second.runs;
        resultSummary = `${first.battingTeam.name} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
      } else {
        resultSummary = 'Match tied!';
      }
    }
  }

  return {
    nextState: state,
    currentInnings: nextInningsNum,
    matchStatus,
    resultSummary,
    ball: {
      type: 'ball',
      matchId,
      cycleNumber,
      innings: currentInningsNum,
      overNumber,
      ballInOver,
      overLabel,
      isLegal,
      isFreeHit,
      runsOffBat,
      extraType,
      extraRuns: extraType === 'wide' || extraType === 'noball' ? extraRuns + 1 : extraRuns,
      totalRuns,
      isWicket,
      wicketType,
      batterOut,
      striker: strikerName,
      nonStriker: nonStrikerName,
      bowler: bowlerName,
      battingTeamCode: innings.battingTeam.code,
      bowlingTeamCode: innings.bowlingTeam.code,
      inningsRuns: innings.runs,
      inningsWickets: innings.wickets,
      inningsLegalBalls: innings.legalBalls,
      runRate: innings.runRate,
      eventLabel,
    },
    overCompleted,
    inningsEnded,
    matchCompleted,
  };
}

/**
 * Generates realistic T20 delivery outcomes with authentic frequencies
 * including wides, no-balls, byes, leg-byes, singles, boundaries, and wickets.
 */
export function generateRealisticDelivery(
  state: MatchRuntimeState,
  currentInningsNum: 1 | 2,
  oversLimit: number,
  rng: () => number = Math.random
): DeliveryInput {
  const innings = currentInningsNum === 1 ? state.innings1 : state.innings2;
  const overProgress = innings ? innings.legalBalls / (oversLimit * 6) : 0;
  const isPowerplay = overProgress < 0.3;
  const isDeath = overProgress >= 0.75;
  const roll = rng();

  // Extras ~9% combined so wides, no-balls, byes, leg-byes show up realistically
  if (roll < 0.04) {
    return { extraType: 'wide', extraRuns: rng() < 0.1 ? 1 : 0 };
  }
  if (roll < 0.062) {
    const batHit = rng() < 0.45 ? (rng() < 0.4 ? 4 : rng() < 0.7 ? 1 : 2) : 0;
    return { extraType: 'noball', runsOffBat: batHit, extraRuns: 0 };
  }
  if (roll < 0.078) {
    return { extraType: 'legbye', extraRuns: rng() < 0.75 ? 1 : 2 };
  }
  if (roll < 0.09) {
    return { extraType: 'bye', extraRuns: rng() < 0.8 ? 1 : 2 };
  }

  // Wickets ~5.2% (higher in death overs, prevented on free hit unless run out)
  const wicketThreshold = isDeath ? 0.155 : isPowerplay ? 0.135 : 0.142;
  if (roll < wicketThreshold) {
    if (state.freeHitNext) {
      return rng() < 0.35
        ? { isWicket: true, wicketType: 'run out', runsOffBat: 0 }
        : { runsOffBat: rng() < 0.5 ? 4 : 1 };
    }
    const typeRoll = rng();
    const wicketType: WicketType =
      typeRoll < 0.46
        ? 'caught'
        : typeRoll < 0.68
          ? 'bowled'
          : typeRoll < 0.83
            ? 'lbw'
            : typeRoll < 0.93
              ? 'run out'
              : 'stumped';
    return { isWicket: true, wicketType, runsOffBat: 0 };
  }

  // Normal scoring distribution tuned to T20 pace (~8.6 RPO)
  const scoreRoll = rng();
  if (isDeath) {
    if (scoreRoll < 0.22) return { runsOffBat: 0 };
    if (scoreRoll < 0.54) return { runsOffBat: 1 };
    if (scoreRoll < 0.68) return { runsOffBat: 2 };
    if (scoreRoll < 0.70) return { runsOffBat: 3 };
    if (scoreRoll < 0.86) return { runsOffBat: 4 };
    return { runsOffBat: 6 };
  }
  if (isPowerplay) {
    if (scoreRoll < 0.32) return { runsOffBat: 0 };
    if (scoreRoll < 0.62) return { runsOffBat: 1 };
    if (scoreRoll < 0.73) return { runsOffBat: 2 };
    if (scoreRoll < 0.75) return { runsOffBat: 3 };
    if (scoreRoll < 0.91) return { runsOffBat: 4 };
    return { runsOffBat: 6 };
  }
  if (scoreRoll < 0.29) return { runsOffBat: 0 };
  if (scoreRoll < 0.66) return { runsOffBat: 1 };
  if (scoreRoll < 0.77) return { runsOffBat: 2 };
  if (scoreRoll < 0.79) return { runsOffBat: 3 };
  if (scoreRoll < 0.92) return { runsOffBat: 4 };
  return { runsOffBat: 6 };
}
