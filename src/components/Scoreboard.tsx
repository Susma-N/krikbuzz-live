'use client';

import { Flame, MapPin, Radio, Sparkles, Zap } from 'lucide-react';
import type { BallEvent, MatchSummary } from '@/lib/types';
import { BallPill } from './BallPill';

function TeamCrest({ code, color }: { code: string; color: string }) {
  return (
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border font-display text-xs font-extrabold tracking-tight"
      style={{
        backgroundColor: `${color}1A`,
        borderColor: `${color}55`,
        color,
      }}
    >
      {code}
    </div>
  );
}

export function Scoreboard({
  match,
  latestBall,
  flashKind,
  replayBanner,
}: {
  match: MatchSummary;
  latestBall: BallEvent | null;
  flashKind: 'four' | 'six' | 'wicket' | null;
  replayBanner: string | null;
}) {
  const active =
    match.currentInnings === 2 && match.state.innings2
      ? match.state.innings2
      : match.state.innings1;
  const firstInn = match.state.innings1;
  const secondInn = match.state.innings2;

  const strikerStats = active.batters.find((b) => b.name === match.state.striker);
  const nonStrikerStats = active.batters.find((b) => b.name === match.state.nonStriker);
  const bowlerStats = active.bowlers.find((b) => b.name === match.state.bowler);

  const flashClass =
    flashKind === 'six'
      ? 'animate-flash-six border-[#00E5FF]/50'
      : flashKind === 'four'
        ? 'animate-flash-four border-[#C8FF00]/50'
        : flashKind === 'wicket'
          ? 'animate-flash-wicket border-[#FF3B5C]/50'
          : 'border-white/[0.08]';

  const statusPill =
    match.status === 'live'
      ? { label: 'LIVE', tone: 'bg-[#FF3B5C] text-white' }
      : match.status === 'innings_break'
        ? { label: 'INNINGS BREAK', tone: 'bg-[#FFB020] text-[#0B0D10]' }
        : match.status === 'completed'
          ? { label: 'FINAL', tone: 'bg-[#C8FF00] text-[#0B0D10]' }
          : { label: 'UPCOMING', tone: 'bg-white/10 text-[#CBD5E1]' };

  const progressPct = Math.min(100, (active.legalBalls / (match.oversLimit * 6)) * 100);

  return (
    <section
      aria-label="Live scoreboard"
      aria-live="polite"
      className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br from-[#141920] via-[#12161C] to-[#0E1217] p-5 sm:p-6 shadow-2xl transition-colors duration-300 ${flashClass}`}
    >
      {/* Subtle decorative glow */}
      <div
        className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full opacity-15 blur-3xl"
        style={{ backgroundColor: active.battingTeam.color }}
      />

      {/* Top meta row */}
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#9AA4B2]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${statusPill.tone}`}
          >
            {match.status === 'live' && <Radio className="h-3 w-3 animate-pulse" />}
            {statusPill.label}
          </span>
          <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#CBD5E1]">
            {match.format} • INN {match.currentInnings}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[#9AA4B2]">
            <MapPin className="h-3 w-3" />
            {match.venue}, {match.city}
          </span>
        </div>

        {match.state.freeHitNext && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#C8FF00] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#0B0D10]">
            <Zap className="h-3 w-3" />
            Free Hit Next
          </span>
        )}
      </div>

      {/* Replay confirmation banner */}
      {replayBanner && (
        <div className="relative mt-3 flex items-center gap-2 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-3 py-1.5 text-xs font-medium text-[#E8FF99]">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#C8FF00]" />
          <span>{replayBanner}</span>
        </div>
      )}

      {/* Main score display */}
      <div className="relative mt-5 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <TeamCrest code={active.battingTeam.code} color={active.battingTeam.color} />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9AA4B2]">
              {active.battingTeam.name}
            </p>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <span className="font-display font-mono-num text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                {active.runs}/{active.wickets}
              </span>
              <span className="font-mono-num text-base sm:text-lg font-semibold text-[#C8FF00]">
                ({active.overs}/{match.oversLimit})
              </span>
            </div>
          </div>
        </div>

        {/* Key metrics */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D10]/60 px-3 py-2 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687382]">
              CRR
            </p>
            <p className="font-mono-num text-base font-bold text-white">
              {active.runRate.toFixed(2)}
            </p>
          </div>
          {match.state.target !== null ? (
            <>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D10]/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687382]">
                  RRR
                </p>
                <p className="font-mono-num text-base font-bold text-[#00E5FF]">
                  {(match.state.requiredRunRate ?? 0).toFixed(2)}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D10]/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687382]">
                  Target
                </p>
                <p className="font-mono-num text-base font-bold text-[#C8FF00]">
                  {match.state.target}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D10]/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687382]">
                  Extras
                </p>
                <p className="font-mono-num text-base font-bold text-[#FFB020]">
                  {active.extras.total}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D10]/60 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#687382]">
                  4s / 6s
                </p>
                <p className="font-mono-num text-base font-bold text-white">
                  {active.fours}/{active.sixes}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Match narrative / chase summary */}
      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5E1]">
        {match.resultSummary ? (
          <p className="font-semibold text-[#C8FF00] flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5" />
            {match.resultSummary}
          </p>
        ) : match.state.target !== null && secondInn ? (
          <p className="font-medium text-[#E2E8F0]">
            Need <span className="font-mono-num font-bold text-[#C8FF00]">{match.state.runsNeeded ?? 0}</span> runs in{' '}
            <span className="font-mono-num font-bold text-white">{match.state.ballsRemaining ?? 0}</span> balls •{' '}
            <span className="text-[#9AA4B2]">
              {firstInn.battingTeam.code} {firstInn.runs}/{firstInn.wickets} ({firstInn.overs})
            </span>
          </p>
        ) : (
          <p className="text-[#9AA4B2]">{match.tossSummary}</p>
        )}

        <p className="text-[11px] font-mono-num text-[#687382]">
          WD {active.extras.wides} · NB {active.extras.noBalls} · B {active.extras.byes} · LB {active.extras.legByes}
        </p>
      </div>

      {/* Innings progress bar */}
      <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#C8FF00] to-[#00E5FF] transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Active crease players + current bowler */}
      <div className="relative mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-[#C8FF00]/20 bg-[#0B0D10]/55 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C8FF00]" />
              <span className="truncate text-xs font-bold text-white">
                {match.state.striker}
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-[#687382]">Striker</p>
          </div>
          <div className="text-right font-mono-num">
            <p className="text-sm font-bold text-[#C8FF00]">
              {strikerStats?.runs ?? 0}
              <span className="text-[11px] font-normal text-[#9AA4B2]">
                ({strikerStats?.balls ?? 0})
              </span>
            </p>
            <p className="text-[10px] text-[#687382]">
              SR {(strikerStats?.strikeRate ?? 0).toFixed(0)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#0B0D10]/55 px-3.5 py-2.5">
          <div className="min-w-0">
            <span className="block truncate text-xs font-semibold text-[#E2E8F0]">
              {match.state.nonStriker}
            </span>
            <p className="mt-0.5 text-[10px] text-[#687382]">Non-striker</p>
          </div>
          <div className="text-right font-mono-num">
            <p className="text-sm font-bold text-white">
              {nonStrikerStats?.runs ?? 0}
              <span className="text-[11px] font-normal text-[#9AA4B2]">
                ({nonStrikerStats?.balls ?? 0})
              </span>
            </p>
            <p className="text-[10px] text-[#687382]">
              SR {(nonStrikerStats?.strikeRate ?? 0).toFixed(0)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#0B0D10]/55 px-3.5 py-2.5">
          <div className="min-w-0">
            <span className="block truncate text-xs font-semibold text-[#00E5FF]">
              {match.state.bowler}
            </span>
            <p className="mt-0.5 text-[10px] text-[#687382]">Bowling</p>
          </div>
          <div className="text-right font-mono-num">
            <p className="text-sm font-bold text-white">
              {bowlerStats?.wickets ?? 0}/{bowlerStats?.runs ?? 0}
            </p>
            <p className="text-[10px] text-[#687382]">
              {bowlerStats?.overs ?? '0.0'} ov
            </p>
          </div>
        </div>
      </div>

      {/* This over pill strip + latest ball ticker */}
      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#687382]">
            This Over
          </span>
          {match.state.currentOverBalls.length === 0 ? (
            <span className="text-xs text-[#687382]">New over starting...</span>
          ) : (
            <div className="flex items-center gap-1.5">
              {match.state.currentOverBalls.map((ev, i) => (
                <BallPill key={`${match.lastSeq}-${i}-${ev}`} label={ev} size="sm" />
              ))}
            </div>
          )}
        </div>

        {latestBall && (
          <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
            <span className="font-mono-num text-[10px] text-[#687382]">
              seq #{latestBall.seq}
            </span>
            <BallPill label={latestBall.eventLabel} size="sm" />
          </div>
        )}
      </div>
    </section>
  );
}
