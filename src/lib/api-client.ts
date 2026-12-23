import type {
  AskResponse,
  AuthUser,
  BallEvent,
  ChatMessage,
  HealthResponse,
  InningsHighlight,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TOKEN_STORAGE_KEY = 'krikbuzz_auth_token';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
    );
  }
  return data as T;
}

export const apiClient = {
  health: () => request<HealthResponse>('/api/health'),

  me: () => request<{ user: AuthUser | null }>('/api/auth/me'),

  signup: async (payload: { email: string; password: string; displayName: string }) => {
    const res = await request<{ user: AuthUser; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    return res;
  },

  login: async (payload: { email: string; password: string }) => {
    const res = await request<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    return res;
  },

  logout: async () => {
    setStoredToken(null);
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  listMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),

  getMatchBundle: (matchId: string) =>
    request<{
      match: MatchSummary;
      nextOpenOver: { innings: 1 | 2; overNumber: number };
      highlights: InningsHighlight[];
      leaderboard: LeaderboardEntry[];
      chat: ChatMessage[];
      myPredictions: PredictionRecord[];
    }>(`/api/matches/${encodeURIComponent(matchId)}`),

  getBallsSince: (matchId: string, since: number) =>
    request<{
      matchId: string;
      since: number;
      latestSeq: number;
      count: number;
      balls: BallEvent[];
    }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),

  submitPrediction: (
    matchId: string,
    payload: { bucket: PredictionBucket; overNumber?: number; innings?: 1 | 2 }
  ) =>
    request<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getLeaderboard: (matchId: string) =>
    request<{
      matchId: string;
      leaderboard: LeaderboardEntry[];
      me: LeaderboardEntry | null;
    }>(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),

  sendChat: (matchId: string, message: string) =>
    request<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  askMatch: (matchId: string, question: string) =>
    request<AskResponse>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (
    matchId: string,
    payload: {
      action: 'step' | 'start' | 'pause' | 'reset' | 'burst' | 'custom';
      count?: number;
      delivery?: {
        runsOffBat?: number;
        extraType?: 'wide' | 'noball' | 'bye' | 'legbye' | null;
        extraRuns?: number;
        isWicket?: boolean;
        wicketType?: 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped' | null;
      };
    }
  ) =>
    request<{
      action: string;
      ball?: BallEvent;
      balls?: BallEvent[];
      match: MatchSummary;
      scoredPredictionsCount?: number;
    }>(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
