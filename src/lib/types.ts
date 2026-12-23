export type UserRole = 'fan' | 'admin';

export type MatchStatus = 'upcoming' | 'live' | 'innings_break' | 'completed';

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarColor: string;
  createdAt: string;
}

export interface TeamInfo {
  code: string;
  name: string;
  color: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal?: string;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface ExtrasSummary {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface InningsSnapshot {
  innings: 1 | 2;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: ExtrasSummary;
  fours: number;
  sixes: number;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  currentOverRuns: number;
  isCompleted: boolean;
  completedReason?: string;
}

export interface MatchRuntimeState {
  striker: string;
  nonStriker: string;
  bowler: string;
  lastBowler: string | null;
  battingOrderIndex: number;
  bowlerIndex: number;
  freeHitNext: boolean;
  target: number | null;
  requiredRunRate: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  innings1: InningsSnapshot;
  innings2: InningsSnapshot | null;
  currentOverBalls: string[];
  overTotals: Array<{
    innings: 1 | 2;
    overNumber: number;
    runs: number;
    wickets: number;
  }>;
  simulatorPaused?: boolean;
  completedAt?: string | null;
  nextCycleAt?: string | null;
}

export interface MatchSummary {
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  city: string;
  format: string;
  oversLimit: number;
  status: MatchStatus;
  teamHome: TeamInfo;
  teamAway: TeamInfo;
  tossSummary: string;
  currentInnings: 1 | 2;
  cycleNumber: number;
  lastSeq: number;
  resultSummary: string | null;
  state: MatchRuntimeState;
  updatedAt: string;
}

export interface BallEvent {
  type: 'ball';
  id?: number;
  matchId: string;
  seq: number;
  cycleNumber: number;
  innings: 1 | 2;
  overNumber: number; // 1-indexed over number (over 1 = 0.1..0.6)
  ballInOver: number; // 1..6 for legal balls, or current legal ball count for extras
  overLabel: string; // e.g. "0.4"
  isLegal: boolean;
  isFreeHit: boolean;
  runsOffBat: number;
  extraType: ExtraType | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  batterOut: string | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  battingTeamCode: string;
  bowlingTeamCode: string;
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
  runRate: number;
  eventLabel: string; // e.g. "0", "1", "4", "6", "W", "WD", "NB+4", "1B", "2LB"
  commentary: string;
  commentarySource: 'template' | 'gemini';
  createdAt: string;
  match?: MatchSummary;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  userId: string;
  cycleNumber: number;
  innings: 1 | 2;
  overNumber: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarColor: string;
  totalPoints: number;
  totalPredictions: number;
  scoredPredictions: number;
  exactHits: number;
  adjacentHits: number;
  accuracyPct: number;
}

export interface ChatMessage {
  type: 'chat';
  id: number;
  matchId: string;
  userId: string;
  displayName: string;
  userRole: UserRole;
  avatarColor: string;
  message: string;
  createdAt: string;
}

export interface InningsHighlight {
  id?: number;
  matchId: string;
  cycleNumber: number;
  innings: 1 | 2;
  rankOrder: 1 | 2 | 3;
  title: string;
  summary: string;
  statBadge: string;
  source: 'template' | 'gemini';
  createdAt: string;
}

export interface AskResponse {
  question: string;
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: 'gemini' | 'local-grounded';
  evidence: string[];
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  database: {
    mode: 'postgres' | 'sqlite';
    connected: boolean;
  };
  ai: {
    provider: 'gemini' | 'local-fallback';
    configured: boolean;
    model: string;
  };
  simulator: {
    enabled: boolean;
    intervalMs: number;
    runningMatches: string[];
  };
  realtime: {
    connectedClients: number;
    redisEnabled: boolean;
  };
  timestamp: string;
}

export type RealtimeServerEvent =
  | BallEvent
  | ChatMessage
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      source: 'template' | 'gemini';
    }
  | {
      type: 'match_state';
      matchId: string;
      match: MatchSummary;
    }
  | {
      type: 'innings_highlights';
      matchId: string;
      cycleNumber: number;
      innings: 1 | 2;
      highlights: InningsHighlight[];
    }
  | {
      type: 'leaderboard';
      matchId: string;
      overNumber: number;
      innings: 1 | 2;
      actualRuns: number;
      actualBucket: PredictionBucket;
      entries: LeaderboardEntry[];
    }
  | {
      type: 'replay_complete';
      matchId: string;
      replayedCount: number;
      since: number;
      latestSeq: number;
    }
  | {
      type: 'pong';
      timestamp: string;
    };
