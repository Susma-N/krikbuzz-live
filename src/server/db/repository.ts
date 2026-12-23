import crypto from 'node:crypto';
import type {
  AuthUser,
  BallEvent,
  ChatMessage,
  ExtraType,
  InningsHighlight,
  LeaderboardEntry,
  MatchRuntimeState,
  MatchStatus,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  TeamInfo,
  UserRole,
} from '../../lib/types.js';
import {
  applyDelivery,
  bucketForRuns,
  createInitialMatchState,
  scorePredictionBucket,
  type DeliveryInput,
  type EngineApplyResult,
} from '../cricket/engine.js';
import type { DbClient } from './adapter.js';
import { getDb } from './index.js';

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function toBool(val: unknown): boolean {
  return val === true || val === 1 || val === '1' || val === 'true';
}

function mapMatchRow(row: Record<string, unknown>): MatchSummary {
  const teamHome: TeamInfo = {
    code: String(row.team_home_code),
    name: String(row.team_home_name),
    color: String(row.team_home_color),
  };
  const teamAway: TeamInfo = {
    code: String(row.team_away_code),
    name: String(row.team_away_name),
    color: String(row.team_away_color),
  };
  const fallbackState = createInitialMatchState(teamHome, teamAway);
  const state = parseJson<MatchRuntimeState>(row.state_json, fallbackState);
  if (!state.innings1) {
    Object.assign(state, fallbackState);
  }

  return {
    id: String(row.id),
    title: String(row.title),
    shortTitle: String(row.short_title),
    venue: String(row.venue),
    city: String(row.city),
    format: String(row.format),
    oversLimit: Number(row.overs_limit),
    status: String(row.status) as MatchStatus,
    teamHome,
    teamAway,
    tossSummary: String(row.toss_summary ?? ''),
    currentInnings: (Number(row.current_innings) === 2 ? 2 : 1) as 1 | 2,
    cycleNumber: Number(row.cycle_number ?? 1),
    lastSeq: Number(row.last_seq ?? 0),
    resultSummary: row.result_summary ? String(row.result_summary) : null,
    state,
    updatedAt: toIso(row.updated_at),
  };
}

function mapBallRow(row: Record<string, unknown>): BallEvent {
  return {
    type: 'ball',
    id: Number(row.id),
    matchId: String(row.match_id),
    seq: Number(row.seq),
    cycleNumber: Number(row.cycle_number ?? 1),
    innings: (Number(row.innings) === 2 ? 2 : 1) as 1 | 2,
    overNumber: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    overLabel: String(row.over_label),
    isLegal: toBool(row.is_legal),
    isFreeHit: toBool(row.is_free_hit),
    runsOffBat: Number(row.runs_off_bat),
    extraType: row.extra_type ? (String(row.extra_type) as ExtraType) : null,
    extraRuns: Number(row.extra_runs),
    totalRuns: Number(row.total_runs),
    isWicket: toBool(row.is_wicket),
    wicketType: row.wicket_type ? String(row.wicket_type) : null,
    batterOut: row.batter_out ? String(row.batter_out) : null,
    striker: String(row.striker),
    nonStriker: String(row.non_striker),
    bowler: String(row.bowler),
    battingTeamCode: String(row.batting_team_code),
    bowlingTeamCode: String(row.bowling_team_code),
    inningsRuns: Number(row.innings_runs),
    inningsWickets: Number(row.innings_wickets),
    inningsLegalBalls: Number(row.innings_legal_balls),
    runRate: Number(row.run_rate),
    eventLabel: String(row.event_label),
    commentary: String(row.commentary ?? ''),
    commentarySource: (String(row.commentary_source) === 'gemini' ? 'gemini' : 'template'),
    createdAt: toIso(row.created_at),
  };
}

function mapPredictionRow(row: Record<string, unknown>): PredictionRecord {
  return {
    id: Number(row.id),
    matchId: String(row.match_id),
    userId: String(row.user_id),
    cycleNumber: Number(row.cycle_number ?? 1),
    innings: (Number(row.innings) === 2 ? 2 : 1) as 1 | 2,
    overNumber: Number(row.over_number),
    bucket: String(row.bucket) as PredictionBucket,
    status: String(row.status) as 'pending' | 'scored',
    actualRuns: row.actual_runs !== null && row.actual_runs !== undefined ? Number(row.actual_runs) : null,
    actualBucket: row.actual_bucket ? (String(row.actual_bucket) as PredictionBucket) : null,
    pointsAwarded: Number(row.points_awarded ?? 0),
    createdAt: toIso(row.created_at),
    scoredAt: row.scored_at ? toIso(row.scored_at) : null,
  };
}

function mapChatRow(row: Record<string, unknown>): ChatMessage {
  return {
    type: 'chat',
    id: Number(row.id),
    matchId: String(row.match_id),
    userId: String(row.user_id),
    displayName: String(row.display_name),
    userRole: (String(row.user_role) === 'admin' ? 'admin' : 'fan') as UserRole,
    avatarColor: String(row.avatar_color ?? '#C8FF00'),
    message: String(row.message),
    createdAt: toIso(row.created_at),
  };
}

function mapHighlightRow(row: Record<string, unknown>): InningsHighlight {
  return {
    id: Number(row.id),
    matchId: String(row.match_id),
    cycleNumber: Number(row.cycle_number ?? 1),
    innings: (Number(row.innings) === 2 ? 2 : 1) as 1 | 2,
    rankOrder: (Number(row.rank_order) as 1 | 2 | 3),
    title: String(row.title),
    summary: String(row.summary),
    statBadge: String(row.stat_badge ?? ''),
    source: (String(row.source) === 'gemini' ? 'gemini' : 'template'),
    createdAt: toIso(row.created_at),
  };
}

// ============================================================================
// Users
// ============================================================================

const AVATAR_PALETTE = ['#C8FF00', '#00E5FF', '#FF3B5C', '#FFB020', '#A855F7', '#34D399'];

export async function findUserByEmail(email: string): Promise<(AuthUser & { passwordHash: string }) | null> {
  const db = await getDb();
  const res = await db.query(
    `SELECT id, email, display_name, password_hash, role, avatar_color, created_at
     FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [email]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    passwordHash: String(row.password_hash),
    role: (String(row.role) === 'admin' ? 'admin' : 'fan') as UserRole,
    avatarColor: String(row.avatar_color ?? '#C8FF00'),
    createdAt: toIso(row.created_at),
  };
}

export async function createUser(input: {
  email: string;
  displayName: string;
  passwordHash: string;
  role?: UserRole;
}): Promise<AuthUser> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const email = input.email.trim().toLowerCase();
  const role: UserRole = input.role ?? 'fan';
  const avatarColor = AVATAR_PALETTE[email.length % AVATAR_PALETTE.length];

  try {
    await db.query(
      `INSERT INTO users (id, email, display_name, password_hash, role, avatar_color, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, email, input.displayName.trim(), input.passwordHash, role, avatarColor, now, now]
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }
    throw err;
  }

  return {
    id,
    email,
    displayName: input.displayName.trim(),
    role,
    avatarColor,
    createdAt: now,
  };
}

// ============================================================================
// Matches
// ============================================================================

export async function listMatches(): Promise<MatchSummary[]> {
  const db = await getDb();
  const res = await db.query(
    `SELECT * FROM matches
     ORDER BY CASE id WHEN 'demo' THEN 0 ELSE 1 END,
              CASE status WHEN 'live' THEN 0 WHEN 'innings_break' THEN 1 WHEN 'upcoming' THEN 2 ELSE 3 END,
              created_at ASC`
  );
  return res.rows.map(mapMatchRow);
}

export async function getMatchById(matchId: string): Promise<MatchSummary | null> {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM matches WHERE id = $1 LIMIT 1`, [matchId]);
  if (!res.rows[0]) return null;
  return mapMatchRow(res.rows[0]);
}

export async function getBallsSince(
  matchId: string,
  sinceSeq: number,
  limit = 500
): Promise<BallEvent[]> {
  const db = await getDb();
  const safeSince = Number.isFinite(sinceSeq) && sinceSeq > 0 ? Math.floor(sinceSeq) : 0;
  const safeLimit = Math.max(1, Math.min(2000, limit));
  const res = await db.query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC
     LIMIT $3`,
    [matchId, safeSince, safeLimit]
  );
  return res.rows.map(mapBallRow);
}

export async function getRecentCycleBalls(
  matchId: string,
  cycleNumber: number,
  limit = 300
): Promise<BallEvent[]> {
  const db = await getDb();
  const res = await db.query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND cycle_number = $2
     ORDER BY seq ASC
     LIMIT $3`,
    [matchId, cycleNumber, limit]
  );
  return res.rows.map(mapBallRow);
}

export async function updateBallCommentary(
  matchId: string,
  seq: number,
  commentary: string,
  source: 'template' | 'gemini'
): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE balls SET commentary = $1, commentary_source = $2 WHERE match_id = $3 AND seq = $4`,
    [commentary, source, matchId, seq]
  );
}

export async function setMatchSimulatorPaused(matchId: string, paused: boolean): Promise<MatchSummary> {
  const db = await getDb();
  return db.withTransaction(async (client) => {
    const matchRes = await client.query(`SELECT * FROM matches WHERE id = $1`, [matchId]);
    if (!matchRes.rows[0]) {
      throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');
    }
    const match = mapMatchRow(matchRes.rows[0]);
    match.state.simulatorPaused = paused;
    const now = new Date().toISOString();
    await client.query(
      `UPDATE matches SET state_json = $1, updated_at = $2 WHERE id = $3`,
      [JSON.stringify(match.state), now, matchId]
    );
    match.updatedAt = now;
    return match;
  });
}

/**
 * Resets a match to start a fresh innings cycle while STRICTLY preserving
 * monotonically increasing `last_seq` so sequence numbers never repeat or collide!
 */
export async function resetMatchCycle(matchId: string): Promise<MatchSummary> {
  const db = await getDb();
  return db.withTransaction(async (client) => {
    const suffix = db.mode === 'postgres' ? ' FOR UPDATE' : '';
    const matchRes = await client.query(`SELECT * FROM matches WHERE id = $1${suffix}`, [matchId]);
    if (!matchRes.rows[0]) {
      throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');
    }
    const current = mapMatchRow(matchRes.rows[0]);
    const freshState = createInitialMatchState(current.teamHome, current.teamAway);
    const nextCycle = current.cycleNumber + 1;
    const now = new Date().toISOString();

    await client.query(
      `UPDATE matches
       SET status = 'live',
           current_innings = 1,
           cycle_number = $1,
           result_summary = NULL,
           state_json = $2,
           updated_at = $3
       WHERE id = $4`,
      [nextCycle, JSON.stringify(freshState), now, matchId]
    );

    return {
      ...current,
      status: 'live',
      currentInnings: 1,
      cycleNumber: nextCycle,
      resultSummary: null,
      state: freshState,
      updatedAt: now,
    };
  });
}

export interface RecordBallTxResult {
  ball: BallEvent;
  match: MatchSummary;
  engineResult: EngineApplyResult;
  scoredPredictionsCount: number;
  actualOverRuns: number | null;
  actualOverBucket: PredictionBucket | null;
}

/**
 * ATOMIC TRANSACTION:
 * 1. Locks the match row (SELECT ... FOR UPDATE on Postgres, BEGIN IMMEDIATE on SQLite).
 * 2. Computes next monotonic `seq = MAX(last_seq, MAX(balls.seq)) + 1`.
 * 3. Applies cricket rules via the pure engine.
 * 4. Persists the ball with UNIQUE (match_id, seq) guarantee.
 * 5. If an over completed, atomically scores all pending predictions for that over (10 exact / 3 adjacent).
 * 6. Persists updated match state & last_seq.
 */
export async function recordBallTransaction(
  matchId: string,
  deliveryInput: DeliveryInput,
  initialCommentary: string
): Promise<RecordBallTxResult> {
  const db = await getDb();

  return db.withTransaction(async (client) => {
    const lockClause = db.mode === 'postgres' ? ' FOR UPDATE' : '';
    const matchRes = await client.query(
      `SELECT * FROM matches WHERE id = $1${lockClause}`,
      [matchId]
    );
    if (!matchRes.rows[0]) {
      throw new AppError(`Match '${matchId}' not found`, 404, 'MATCH_NOT_FOUND');
    }

    const match = mapMatchRow(matchRes.rows[0]);

    // Guard against stale seq after crash/restart by cross-checking actual max(seq) in balls table
    const maxRes = await client.query<{ max_seq: number | null }>(
      `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`,
      [matchId]
    );
    const maxBallSeq = Number(maxRes.rows[0]?.max_seq ?? 0);
    const nextSeq = Math.max(match.lastSeq, maxBallSeq) + 1;

    // If match was previously completed, seamlessly keep calling reset first (caller handles cycle breaks)
    if (match.status === 'completed') {
      throw new AppError('Match is already completed. Start a new cycle to simulate more balls.', 409, 'MATCH_COMPLETED');
    }

    const engineResult = applyDelivery(
      matchId,
      match.cycleNumber,
      match.oversLimit,
      match.currentInnings,
      match.state,
      deliveryInput
    );

    const now = new Date().toISOString();
    const b = engineResult.ball;

    const insertRes = await client.query<{ id: number }>(
      `INSERT INTO balls (
        match_id, seq, cycle_number, innings, over_number, ball_in_over, over_label,
        is_legal, is_free_hit, runs_off_bat, extra_type, extra_runs, total_runs,
        is_wicket, wicket_type, batter_out, striker, non_striker, bowler,
        batting_team_code, bowling_team_code, innings_runs, innings_wickets,
        innings_legal_balls, run_rate, event_label, commentary, commentary_source, created_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17, $18, $19,
        $20, $21, $22, $23,
        $24, $25, $26, $27, 'template', $28
      ) RETURNING id`,
      [
        matchId, nextSeq, b.cycleNumber, b.innings, b.overNumber, b.ballInOver, b.overLabel,
        b.isLegal, b.isFreeHit, b.runsOffBat, b.extraType, b.extraRuns, b.totalRuns,
        b.isWicket, b.wicketType, b.batterOut, b.striker, b.nonStriker, b.bowler,
        b.battingTeamCode, b.bowlingTeamCode, b.inningsRuns, b.inningsWickets,
        b.inningsLegalBalls, b.runRate, b.eventLabel, initialCommentary, now,
      ]
    );

    // Score predictions transactionally when an over finishes
    let scoredPredictionsCount = 0;
    let actualOverRuns: number | null = null;
    let actualOverBucket: PredictionBucket | null = null;

    if (engineResult.overCompleted) {
      const oc = engineResult.overCompleted;
      actualOverRuns = oc.runs;
      actualOverBucket = bucketForRuns(oc.runs);
      scoredPredictionsCount = await scoreOverPredictionsTx(
        client,
        matchId,
        match.cycleNumber,
        oc.innings,
        oc.overNumber,
        oc.runs,
        now
      );
    }

    // Keep demo match status clean (transition innings_break -> live automatically on next ball)
    await client.query(
      `UPDATE matches
       SET status = $1,
           current_innings = $2,
           last_seq = $3,
           result_summary = $4,
           state_json = $5,
           updated_at = $6
       WHERE id = $7`,
      [
        engineResult.matchStatus,
        engineResult.currentInnings,
        nextSeq,
        engineResult.resultSummary,
        JSON.stringify(engineResult.nextState),
        now,
        matchId,
      ]
    );

    const updatedMatch: MatchSummary = {
      ...match,
      status: engineResult.matchStatus,
      currentInnings: engineResult.currentInnings,
      lastSeq: nextSeq,
      resultSummary: engineResult.resultSummary,
      state: engineResult.nextState,
      updatedAt: now,
    };

    const fullBall: BallEvent = {
      ...b,
      id: Number(insertRes.rows[0]?.id ?? nextSeq),
      seq: nextSeq,
      commentary: initialCommentary,
      commentarySource: 'template',
      createdAt: now,
      match: updatedMatch,
    };

    return {
      ball: fullBall,
      match: updatedMatch,
      engineResult,
      scoredPredictionsCount,
      actualOverRuns,
      actualOverBucket,
    };
  });
}

async function scoreOverPredictionsTx(
  client: DbClient,
  matchId: string,
  cycleNumber: number,
  innings: 1 | 2,
  overNumber: number,
  actualRuns: number,
  nowIso: string
): Promise<number> {
  const actualBucket = bucketForRuns(actualRuns);
  const pendingRes = await client.query(
    `SELECT id, bucket FROM predictions
     WHERE match_id = $1 AND cycle_number = $2 AND innings = $3 AND over_number = $4 AND status = 'pending'`,
    [matchId, cycleNumber, innings, overNumber]
  );

  for (const row of pendingRes.rows) {
    const predictedBucket = String(row.bucket) as PredictionBucket;
    const points = scorePredictionBucket(predictedBucket, actualBucket);
    await client.query(
      `UPDATE predictions
       SET status = 'scored',
           actual_runs = $1,
           actual_bucket = $2,
           points_awarded = $3,
           scored_at = $4
       WHERE id = $5`,
      [actualRuns, actualBucket, points, nowIso, row.id]
    );
  }

  return pendingRes.rows.length;
}

// ============================================================================
// Predictions & Leaderboard
// ============================================================================

export function getNextOpenOver(match: MatchSummary): {
  innings: 1 | 2;
  overNumber: number;
} {
  if (match.status === 'innings_break') {
    return { innings: 2, overNumber: 1 };
  }
  const inningsSnapshot =
    match.currentInnings === 1 ? match.state.innings1 : match.state.innings2;
  if (!inningsSnapshot || inningsSnapshot.legalBalls === 0) {
    return { innings: match.currentInnings, overNumber: 1 };
  }
  const currentOverStarted = Math.floor(inningsSnapshot.legalBalls / 6) + 1;
  // Once a ball in over N is bowled, over N is locked; next open over is N+1.
  if (inningsSnapshot.legalBalls % 6 === 0 && match.state.currentOverBalls.length === 0) {
    // Exactly between overs: over (legalBalls/6 + 1) hasn't started yet!
    return { innings: match.currentInnings, overNumber: currentOverStarted };
  }
  return { innings: match.currentInnings, overNumber: currentOverStarted + 1 };
}

export async function createPrediction(input: {
  matchId: string;
  userId: string;
  bucket: PredictionBucket;
  overNumber?: number;
  innings?: 1 | 2;
}): Promise<PredictionRecord> {
  const db = await getDb();

  return db.withTransaction(async (client) => {
    const lockClause = db.mode === 'postgres' ? ' FOR UPDATE' : '';
    const matchRes = await client.query(`SELECT * FROM matches WHERE id = $1${lockClause}`, [input.matchId]);
    if (!matchRes.rows[0]) {
      throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');
    }
    const match = mapMatchRow(matchRes.rows[0]);
    if (match.status === 'completed') {
      throw new AppError('Predictions are closed because this match has completed.', 409, 'MATCH_COMPLETED');
    }

    const nextOpen = getNextOpenOver(match);
    const targetInnings: 1 | 2 = input.innings ?? nextOpen.innings;
    const targetOver: number = input.overNumber ?? nextOpen.overNumber;

    if (targetOver > match.oversLimit) {
      throw new AppError(
        `Over ${targetOver} exceeds the ${match.oversLimit}-over match limit.`,
        400,
        'INVALID_OVER'
      );
    }

    // Lock check: if target innings already passed, or target over already has any delivered ball -> LOCKED!
    if (targetInnings < match.currentInnings) {
      throw new AppError(
        `Innings ${targetInnings} has already ended. Predictions are locked.`,
        409,
        'OVER_LOCKED'
      );
    }

    const startedBallRes = await client.query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM balls
       WHERE match_id = $1 AND cycle_number = $2 AND innings = $3 AND over_number = $4`,
      [input.matchId, match.cycleNumber, targetInnings, targetOver]
    );
    if (Number(startedBallRes.rows[0]?.cnt ?? 0) > 0) {
      throw new AppError(
        `Over ${targetOver} (Innings ${targetInnings}) has already started. Predictions are locked!`,
        409,
        'OVER_LOCKED'
      );
    }

    // One prediction per user per over
    const existingRes = await client.query(
      `SELECT id FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND cycle_number = $3 AND innings = $4 AND over_number = $5`,
      [input.matchId, input.userId, match.cycleNumber, targetInnings, targetOver]
    );
    if (existingRes.rows.length > 0) {
      throw new AppError(
        `You already submitted a prediction for Over ${targetOver} (Innings ${targetInnings}).`,
        409,
        'DUPLICATE_PREDICTION'
      );
    }

    const now = new Date().toISOString();
    try {
      const insertRes = await client.query(
        `INSERT INTO predictions (
          match_id, user_id, cycle_number, innings, over_number, bucket, status, points_awarded, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', 0, $7)
        RETURNING *`,
        [input.matchId, input.userId, match.cycleNumber, targetInnings, targetOver, input.bucket, now]
      );
      return mapPredictionRow(insertRes.rows[0]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('unique') || msg.includes('duplicate')) {
        throw new AppError(
          `You already submitted a prediction for Over ${targetOver} (Innings ${targetInnings}).`,
          409,
          'DUPLICATE_PREDICTION'
        );
      }
      throw err;
    }
  });
}

export async function getUserPredictions(
  matchId: string,
  userId: string
): Promise<PredictionRecord[]> {
  const db = await getDb();
  const res = await db.query(
    `SELECT * FROM predictions
     WHERE match_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 50`,
    [matchId, userId]
  );
  return res.rows.map(mapPredictionRow);
}

export async function getLeaderboard(matchId: string, limit = 50): Promise<LeaderboardEntry[]> {
  const db = await getDb();
  // Portable SQL working identically on both PostgreSQL and SQLite
  const res = await db.query(
    `SELECT
       p.user_id,
       u.display_name,
       u.avatar_color,
       COALESCE(SUM(p.points_awarded), 0) AS total_points,
       COUNT(*) AS total_predictions,
       SUM(CASE WHEN p.status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions,
       SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits,
       SUM(CASE WHEN p.points_awarded = 3 THEN 1 ELSE 0 END) AS adjacent_hits
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY p.user_id, u.display_name, u.avatar_color
     ORDER BY total_points DESC, exact_hits DESC, adjacent_hits DESC, u.display_name ASC
     LIMIT $2`,
    [matchId, limit]
  );

  return res.rows.map((row, idx) => {
    const scored = Number(row.scored_predictions ?? 0);
    const exact = Number(row.exact_hits ?? 0);
    return {
      rank: idx + 1,
      userId: String(row.user_id),
      displayName: String(row.display_name),
      avatarColor: String(row.avatar_color ?? '#C8FF00'),
      totalPoints: Number(row.total_points ?? 0),
      totalPredictions: Number(row.total_predictions ?? 0),
      scoredPredictions: scored,
      exactHits: exact,
      adjacentHits: Number(row.adjacent_hits ?? 0),
      accuracyPct: scored > 0 ? Number(((exact * 100) / scored).toFixed(1)) : 0,
    };
  });
}

// ============================================================================
// Fan Chat
// ============================================================================

export async function saveChatMessage(input: {
  matchId: string;
  user: AuthUser;
  message: string;
}): Promise<ChatMessage> {
  const db = await getDb();
  const now = new Date().toISOString();
  const res = await db.query(
    `INSERT INTO chat_messages (
      match_id, user_id, display_name, user_role, avatar_color, message, moderation_status, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7)
    RETURNING *`,
    [
      input.matchId,
      input.user.id,
      input.user.displayName,
      input.user.role,
      input.user.avatarColor,
      input.message,
      now,
    ]
  );
  return mapChatRow(res.rows[0]);
}

export async function getRecentChatMessages(
  matchId: string,
  limit = 60
): Promise<ChatMessage[]> {
  const db = await getDb();
  const res = await db.query(
    `SELECT * FROM chat_messages
     WHERE match_id = $1 AND moderation_status = 'approved'
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [matchId, limit]
  );
  return res.rows.map(mapChatRow).reverse();
}

// ============================================================================
// Innings Highlights
// ============================================================================

export async function saveInningsHighlights(
  matchId: string,
  cycleNumber: number,
  innings: 1 | 2,
  highlights: Array<{ title: string; summary: string; statBadge: string; source: 'template' | 'gemini' }>
): Promise<InningsHighlight[]> {
  const db = await getDb();
  const now = new Date().toISOString();
  const saved: InningsHighlight[] = [];

  await db.withTransaction(async (client) => {
    await client.query(
      `DELETE FROM innings_highlights WHERE match_id = $1 AND cycle_number = $2 AND innings = $3`,
      [matchId, cycleNumber, innings]
    );
    const topThree = highlights.slice(0, 3);
    for (let i = 0; i < topThree.length; i++) {
      const h = topThree[i];
      const rank = (i + 1) as 1 | 2 | 3;
      const res = await client.query(
        `INSERT INTO innings_highlights (
          match_id, cycle_number, innings, rank_order, title, summary, stat_badge, source, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *`,
        [matchId, cycleNumber, innings, rank, h.title, h.summary, h.statBadge, h.source, now]
      );
      saved.push(mapHighlightRow(res.rows[0]));
    }
  });

  return saved;
}

export async function getInningsHighlights(
  matchId: string,
  cycleNumber?: number
): Promise<InningsHighlight[]> {
  const db = await getDb();
  if (cycleNumber !== undefined) {
    const res = await db.query(
      `SELECT * FROM innings_highlights
       WHERE match_id = $1 AND cycle_number = $2
       ORDER BY innings ASC, rank_order ASC`,
      [matchId, cycleNumber]
    );
    return res.rows.map(mapHighlightRow);
  }
  const res = await db.query(
    `SELECT * FROM innings_highlights
     WHERE match_id = $1
     ORDER BY cycle_number DESC, innings ASC, rank_order ASC
     LIMIT 12`,
    [matchId]
  );
  return res.rows.map(mapHighlightRow);
}
