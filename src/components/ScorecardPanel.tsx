'use client';

import type { InningsSnapshot, MatchSummary } from '@/lib/types';

function InningsTable({ innings }: { innings: InningsSnapshot }) {
  return (
    <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#12161C] p-4">
      <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
        <div>
          <h4 className="font-display text-sm font-bold text-white">
            {innings.battingTeam.name}
          </h4>
          <p className="text-[11px] text-[#9AA4B2]">
            Innings {innings.innings} · {innings.completedReason || 'In Progress'}
          </p>
        </div>
        <div className="text-right font-mono-num">
          <p className="text-base font-extrabold text-[#C8FF00]">
            {innings.runs}/{innings.wickets}
          </p>
          <p className="text-[10px] text-[#9AA4B2]">
            {innings.overs} ov · RR {innings.runRate.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Batting table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-[#687382]">
              <th className="py-1.5 pr-2">Batter</th>
              <th className="px-2 py-1.5 text-right">R</th>
              <th className="px-2 py-1.5 text-right">B</th>
              <th className="px-2 py-1.5 text-right">4s</th>
              <th className="px-2 py-1.5 text-right">6s</th>
              <th className="pl-2 py-1.5 text-right">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {innings.batters.map((b) => (
              <tr key={b.name} className="hover:bg-white/[0.02]">
                <td className="py-2 pr-2">
                  <span className="font-semibold text-white">
                    {b.name}
                    {!b.isOut && <span className="text-[#C8FF00]">*</span>}
                  </span>
                  <span className="block text-[10px] text-[#687382]">
                    {b.isOut ? b.dismissal || 'out' : 'not out'}
                  </span>
                </td>
                <td className="px-2 py-2 text-right font-mono-num font-bold text-white">
                  {b.runs}
                </td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.balls}
                </td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.fours}
                </td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.sixes}
                </td>
                <td className="pl-2 py-2 text-right font-mono-num text-[#CBD5E1]">
                  {b.strikeRate.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-[#0B0D10]/70 px-3 py-2 text-[11px] text-[#9AA4B2]">
        <span>
          <strong className="text-white">Extras:</strong> {innings.extras.total}
        </span>
        <span className="font-mono-num">
          (WD {innings.extras.wides}, NB {innings.extras.noBalls}, B {innings.extras.byes}, LB {innings.extras.legByes})
        </span>
      </div>

      {/* Bowling table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-[#687382]">
              <th className="py-1.5 pr-2">Bowler</th>
              <th className="px-2 py-1.5 text-right">O</th>
              <th className="px-2 py-1.5 text-right">M</th>
              <th className="px-2 py-1.5 text-right">R</th>
              <th className="px-2 py-1.5 text-right">W</th>
              <th className="pl-2 py-1.5 text-right">ECON</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {innings.bowlers.map((b) => (
              <tr key={b.name} className="hover:bg-white/[0.02]">
                <td className="py-2 pr-2 font-semibold text-[#E2E8F0]">{b.name}</td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.overs}
                </td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.maidens}
                </td>
                <td className="px-2 py-2 text-right font-mono-num text-[#9AA4B2]">
                  {b.runs}
                </td>
                <td className="px-2 py-2 text-right font-mono-num font-bold text-[#00E5FF]">
                  {b.wickets}
                </td>
                <td className="pl-2 py-2 text-right font-mono-num text-[#CBD5E1]">
                  {b.economy.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ScorecardPanel({ match }: { match: MatchSummary }) {
  return (
    <div className="space-y-4">
      {match.state.innings2 && <InningsTable innings={match.state.innings2} />}
      <InningsTable innings={match.state.innings1} />
    </div>
  );
}
