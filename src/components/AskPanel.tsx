'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import type { AskResponse } from '@/lib/types';

const SUGGESTIONS = [
  'What is the current score and run rate?',
  'How many extras have been bowled?',
  'Who is the top scorer so far?',
  'Who has the best bowling figures?',
];

export function AskPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AskResponse[]>([]);

  const ask = async (q: string) => {
    const clean = q.trim();
    if (clean.length < 3) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.askMatch(matchId, clean);
      setHistory((prev) => [res, ...prev].slice(0, 8));
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to query match data.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-[#C8FF00]/20 bg-gradient-to-br from-[#161E14] to-[#12161C] p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#C8FF00]">
          <Sparkles className="h-3.5 w-3.5" />
          Ask the Match — Grounded AI
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#CBD5E1]">
          Answers strictly from stored match balls, scores, extras & players. Refuses questions outside available data.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about scores, extras, top batter..."
            aria-label="Ask the match a question"
            className="flex-1 rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-xs text-white placeholder-[#687382] focus:border-[#C8FF00] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 3}
            aria-label="Submit question"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00] text-[#0B0D10] transition hover:bg-[#D8FF4D] disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => void ask(s)}
              className="rounded-full border border-white/10 bg-[#0B0D10]/70 px-2.5 py-1 text-[10px] text-[#CBD5E1] transition hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF3B5C]/40 bg-[#FF3B5C]/10 px-3 py-2 text-xs text-[#FFB5C2]">
          {error}
        </div>
      )}

      <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 bg-[#12161C]/60 px-4 py-8 text-center text-xs text-[#9AA4B2]">
            Tap a suggested question or type your own to query live stored match statistics.
          </p>
        ) : (
          history.map((item, idx) => (
            <div
              key={`${idx}-${item.question}`}
              className="rounded-2xl border border-white/[0.07] bg-[#12161C] p-3"
            >
              <p className="text-[11px] font-semibold text-[#9AA4B2]">
                Q: {item.question}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-white">
                {item.answer}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {item.refused ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FFB020]/15 px-2 py-0.5 text-[9px] font-bold uppercase text-[#FFB020]">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    Refused (Out of Scope)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#C8FF00]/12 px-2 py-0.5 text-[9px] font-bold uppercase text-[#C8FF00]">
                    <ShieldCheck className="h-2.5 w-2.5" />
                    Grounded · {item.source === 'gemini' ? 'Gemini AI' : 'Match DB'}
                  </span>
                )}
                {item.evidence.slice(0, 2).map((ev, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-white/[0.05] px-2 py-0.5 font-mono-num text-[9px] text-[#9AA4B2]"
                  >
                    {ev}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
