'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, Loader2, Lock, Target } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import type {
  AuthUser,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
} from '@/lib/types';

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight over / wicket' },
  { value: '6-10', label: '6–10', hint: 'Steady rotation' },
  { value: '11+', label: '11+', hint: 'Boundary blitz' },
];

export function PredictionPanel({
  match,
  nextOpenOver,
  user,
  myPredictions,
  onPredictionCreated,
  onRequireAuth,
  onNotify,
}: {
  match: MatchSummary;
  nextOpenOver: { innings: 1 | 2; overNumber: number };
  user: AuthUser | null;
  myPredictions: PredictionRecord[];
  onPredictionCreated: (pred: PredictionRecord) => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [selected, setSelected] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);

  const existingForOpenOver = myPredictions.find(
    (p) =>
      p.cycleNumber === match.cycleNumber &&
      p.innings === nextOpenOver.innings &&
      p.overNumber === nextOpenOver.overNumber
  );

  const isMatchOver = match.status === 'completed';

  const submit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.submitPrediction(match.id, {
        bucket: selected,
        overNumber: nextOpenOver.overNumber,
        innings: nextOpenOver.innings,
      });
      onPredictionCreated(res.prediction);
      onNotify(
        'success',
        `Locked! Predicted ${res.prediction.bucket} runs for Over ${res.prediction.overNumber}.`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not save prediction';
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/[0.08] bg-[#181D25] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8FF00]">
              <Target className="h-3.5 w-3.5" />
              Next-Over Predictor
            </div>
            <h3 className="mt-1 font-display text-lg font-bold text-white">
              {isMatchOver
                ? 'Match Completed'
                : `Over ${nextOpenOver.overNumber} · Innings ${nextOpenOver.innings}`}
            </h3>
            <p className="mt-0.5 text-xs text-[#9AA4B2]">
              Exact call: <strong className="text-[#C8FF00]">10 pts</strong> · Adjacent:{' '}
              <strong className="text-[#00E5FF]">3 pts</strong> · Locks on first ball
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-[#CBD5E1]">
            <Clock className="h-3 w-3 text-[#C8FF00]" />
            Open
          </span>
        </div>

        {existingForOpenOver ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 p-3.5">
            <Lock className="h-5 w-5 shrink-0 text-[#C8FF00]" />
            <div>
              <p className="text-sm font-bold text-white">
                Locked: <span className="text-[#C8FF00]">{existingForOpenOver.bucket} runs</span>
              </p>
              <p className="text-xs text-[#CBD5E1]">
                One prediction per over. Points are scored automatically when Over{' '}
                {existingForOpenOver.overNumber} ends.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const active = selected === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={isMatchOver || submitting}
                    onClick={() => setSelected(b.value)}
                    aria-pressed={active}
                    className={`rounded-xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-[#C8FF00] bg-[#C8FF00]/15 text-white shadow-[0_0_20px_rgba(200,255,0,0.18)]'
                        : 'border-white/10 bg-[#0B0D10]/70 text-[#CBD5E1] hover:border-white/25'
                    }`}
                  >
                    <span className="block font-display font-mono-num text-lg font-extrabold">
                      {b.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-[#9AA4B2]">{b.hint}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isMatchOver || submitting}
              onClick={submit}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C8FF00] py-2.5 text-sm font-bold text-[#0B0D10] transition hover:bg-[#D8FF4D] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {user
                ? `Lock ${selected} Runs for Over ${nextOpenOver.overNumber}`
                : 'Sign In to Predict'}
            </button>
          </>
        )}
      </div>

      {/* My recent predictions */}
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#9AA4B2]">
          Your Predictions
        </h4>
        {!user ? (
          <p className="rounded-xl border border-dashed border-white/10 bg-[#12161C]/60 p-4 text-center text-xs text-[#9AA4B2]">
            Sign in to track your over calls and compete on the live leaderboard.
          </p>
        ) : myPredictions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 bg-[#12161C]/60 p-4 text-center text-xs text-[#9AA4B2]">
            No predictions placed yet. Pick a bucket above before the next over begins!
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {myPredictions.slice(0, 10).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#12161C] px-3 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">
                    Inn {p.innings} · Over {p.overNumber}
                  </span>
                  <span className="ml-2 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#C8FF00]">
                    {p.bucket}
                  </span>
                </div>
                {p.status === 'scored' ? (
                  <div className="flex items-center gap-2 font-mono-num">
                    <span className="text-[#9AA4B2]">
                      Actual: {p.actualRuns} ({p.actualBucket})
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        p.pointsAwarded === 10
                          ? 'bg-[#C8FF00] text-[#0B0D10]'
                          : p.pointsAwarded === 3
                            ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                            : 'bg-white/[0.06] text-[#687382]'
                      }`}
                    >
                      <CheckCircle2 className="h-2.5 w-2.5" />+{p.pointsAwarded}
                    </span>
                  </div>
                ) : (
                  <span className="rounded-full bg-[#FFB020]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFB020]">
                    Pending
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
