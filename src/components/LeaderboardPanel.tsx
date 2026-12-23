'use client';

import { RefreshCw, Trophy } from 'lucide-react';
import type { AuthUser, LeaderboardEntry } from '@/lib/types';

export function LeaderboardPanel({
  entries,
  currentUser,
  onRefresh,
  loading,
}: {
  entries: LeaderboardEntry[];
  currentUser: AuthUser | null;
  onRefresh: () => void;
  loading?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-[#C8FF00]" />
            Live Prediction Leaderboard
          </h3>
          <p className="text-[11px] text-[#9AA4B2]">
            10 pts exact · 3 pts adjacent
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh leaderboard"
          className="rounded-lg border border-white/10 bg-[#181D25] p-1.5 text-[#9AA4B2] transition hover:border-white/25 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#12161C]/60 px-4 py-10 text-center">
          <Trophy className="mx-auto h-7 w-7 text-[#687382]" />
          <p className="mt-2 text-xs font-medium text-white">No predictions scored yet</p>
          <p className="mt-1 text-[11px] text-[#9AA4B2]">
            Be the first fan on the board by predicting the next over!
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
          {entries.map((entry) => {
            const isMe = currentUser?.id === entry.userId;
            const rankStyle =
              entry.rank === 1
                ? 'bg-[#C8FF00] text-[#0B0D10]'
                : entry.rank === 2
                  ? 'bg-[#00E5FF]/25 text-[#00E5FF]'
                  : entry.rank === 3
                    ? 'bg-[#FFB020]/25 text-[#FFB020]'
                    : 'bg-white/[0.06] text-[#9AA4B2]';

            return (
              <div
                key={entry.userId}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                  isMe
                    ? 'border-[#C8FF00]/40 bg-[#C8FF00]/10'
                    : 'border-white/[0.06] bg-[#12161C]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono-num text-xs font-extrabold ${rankStyle}`}
                  >
                    {entry.rank}
                  </span>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-[#0B0D10]"
                    style={{ backgroundColor: entry.avatarColor }}
                  >
                    {entry.displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {entry.displayName} {isMe && <span className="text-[#C8FF00]">(You)</span>}
                    </p>
                    <p className="font-mono-num text-[10px] text-[#9AA4B2]">
                      {entry.exactHits} exact · {entry.adjacentHits} close · {entry.accuracyPct}%
                    </p>
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <p className="text-sm font-extrabold text-[#C8FF00]">{entry.totalPoints}</p>
                  <p className="text-[9px] uppercase tracking-wider text-[#687382]">PTS</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
