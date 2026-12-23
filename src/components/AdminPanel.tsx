'use client';

import { useState } from 'react';
import { FastForward, Loader2, Pause, Play, RotateCcw, Shield, StepForward } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import type { MatchSummary } from '@/lib/types';

export function AdminPanel({
  match,
  onMatchUpdate,
  onNotify,
}: {
  match: MatchSummary;
  onMatchUpdate: (m: MatchSummary) => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const runAction = async (
    label: string,
    payload: Parameters<typeof apiClient.simulate>[1]
  ) => {
    setBusy(label);
    try {
      const res = await apiClient.simulate(match.id, payload);
      if (res.match) onMatchUpdate(res.match);
      onNotify('success', `Simulator action "${label}" completed.`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Simulation command failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[#C8FF00]/25 bg-[#141A12]/70 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C8FF00]">
          <Shield className="h-3.5 w-3.5" />
          Admin Match Control
        </div>
        <span className="font-mono-num text-[10px] text-[#9AA4B2]">
          Cycle #{match.cycleNumber} · Seq #{match.lastSeq}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void runAction('step', { action: 'step' })}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] py-2 text-xs font-bold text-[#0B0D10] hover:bg-[#D8FF4D] disabled:opacity-50"
        >
          {busy === 'step' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <StepForward className="h-3.5 w-3.5" />}
          +1 Ball
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void runAction('burst', { action: 'burst', count: 6 })}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 py-2 text-xs font-bold text-[#C8FF00] hover:bg-[#C8FF00]/20 disabled:opacity-50"
        >
          {busy === 'burst' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FastForward className="h-3.5 w-3.5" />}
          +1 Over (6)
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() =>
            void runAction(
              match.state.simulatorPaused ? 'start' : 'pause',
              { action: match.state.simulatorPaused ? 'start' : 'pause' }
            )
          }
          className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#181D25] py-2 text-xs font-semibold text-white hover:border-white/30 disabled:opacity-50"
        >
          {match.state.simulatorPaused ? (
            <>
              <Play className="h-3.5 w-3.5 text-[#C8FF00]" />
              Resume Auto
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5 text-[#FFB020]" />
              Pause Auto
            </>
          )}
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void runAction('reset', { action: 'reset' })}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#FF3B5C]/30 bg-[#FF3B5C]/10 py-2 text-xs font-semibold text-[#FF99AB] hover:bg-[#FF3B5C]/20 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Cycle
        </button>
      </div>

      {/* Quick test events for wides / no-balls / wickets */}
      <div className="pt-1">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9AA4B2]">
          Inject Test Delivery
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { label: '4', delivery: { runsOffBat: 4 } },
            { label: '6', delivery: { runsOffBat: 6 } },
            { label: 'WD', delivery: { extraType: 'wide' as const } },
            { label: 'NB', delivery: { extraType: 'noball' as const, runsOffBat: 1 } },
            { label: 'B', delivery: { extraType: 'bye' as const, extraRuns: 1 } },
            { label: 'LB', delivery: { extraType: 'legbye' as const, extraRuns: 2 } },
            { label: 'W', delivery: { isWicket: true, wicketType: 'bowled' as const } },
            { label: '0', delivery: { runsOffBat: 0 } },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(btn.label, { action: 'custom', delivery: btn.delivery })
              }
              className="rounded-lg border border-white/10 bg-[#0B0D10] py-1.5 font-mono-num text-[11px] font-bold text-white hover:border-[#C8FF00] hover:text-[#C8FF00] disabled:opacity-40"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
