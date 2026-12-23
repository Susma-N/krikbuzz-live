'use client';

import { Sparkles, Radio } from 'lucide-react';
import type { BallEvent } from '@/lib/types';
import { BallPill } from './BallPill';

export function BallFeed({
  balls,
  loading,
}: {
  balls: BallEvent[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-20 animate-pulse rounded-2xl border border-white/[0.06] bg-[#12161C]"
          />
        ))}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#12161C]/60 px-6 py-12 text-center">
        <Radio className="h-8 w-8 text-[#C8FF00]/60 animate-pulse" />
        <h3 className="mt-3 font-display text-base font-semibold text-white">
          Waiting for the first delivery
        </h3>
        <p className="mt-1 max-w-sm text-xs text-[#9AA4B2]">
          Live ball-by-ball updates stream automatically every few seconds over Socket.IO.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5" role="feed" aria-label="Ball-by-ball commentary feed">
      {balls.map((ball, idx) => {
        const isTop = idx === 0;
        const isBig =
          ball.isWicket || ball.runsOffBat === 4 || ball.runsOffBat === 6;

        return (
          <article
            key={`${ball.matchId}-${ball.seq}`}
            className={`group flex gap-3 rounded-2xl border p-3.5 transition ${
              isTop ? 'animate-ball-pop' : ''
            } ${
              ball.isWicket
                ? 'border-[#FF3B5C]/30 bg-[#1B1217]/80'
                : ball.runsOffBat === 6
                  ? 'border-[#00E5FF]/25 bg-[#0F1B22]/80'
                  : ball.runsOffBat === 4
                    ? 'border-[#C8FF00]/25 bg-[#151C12]/80'
                    : 'border-white/[0.06] bg-[#12161C] hover:border-white/12'
            }`}
          >
            <div className="flex shrink-0 flex-col items-center gap-1.5 pt-0.5">
              <span className="font-mono-num text-[11px] font-bold text-[#9AA4B2]">
                {ball.overLabel}
              </span>
              <BallPill label={ball.eventLabel} size={isBig ? 'md' : 'sm'} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="text-xs font-semibold text-white">
                  {ball.bowler}{' '}
                  <span className="font-normal text-[#687382]">to</span>{' '}
                  {ball.striker}
                </p>
                <div className="flex items-center gap-1.5">
                  {ball.commentarySource === 'gemini' && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#C8FF00]/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#C8FF00]">
                      <Sparkles className="h-2.5 w-2.5" />
                      AI
                    </span>
                  )}
                  <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono-num text-[10px] text-[#9AA4B2]">
                    {ball.battingTeamCode} {ball.inningsRuns}/{ball.inningsWickets}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#687382]">
                    #{ball.seq}
                  </span>
                </div>
              </div>

              <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                {ball.commentary}
              </p>

              {(ball.extraType || ball.isFreeHit || ball.isWicket) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ball.extraType && (
                    <span className="rounded-full bg-[#FFB020]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#FFB020]">
                      {ball.extraType} (+{ball.extraRuns})
                    </span>
                  )}
                  {ball.isFreeHit && (
                    <span className="rounded-full bg-[#C8FF00]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#C8FF00]">
                      Free Hit
                    </span>
                  )}
                  {ball.isWicket && ball.wicketType && (
                    <span className="rounded-full bg-[#FF3B5C]/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#FF99AB]">
                      OUT • {ball.wicketType}
                      {ball.batterOut ? ` (${ball.batterOut})` : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
