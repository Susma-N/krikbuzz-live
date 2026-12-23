'use client';

import { Sparkles, Award } from 'lucide-react';
import type { InningsHighlight } from '@/lib/types';

export function HighlightsPanel({ highlights }: { highlights: InningsHighlight[] }) {
  if (highlights.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#12161C]/60 px-6 py-10 text-center">
        <Award className="h-8 w-8 text-[#687382]" />
        <h3 className="mt-3 font-display text-sm font-semibold text-white">
          Innings highlights unlock at the break
        </h3>
        <p className="mt-1 max-w-sm text-xs text-[#9AA4B2]">
          Three data-grounded AI highlights are generated automatically when each innings finishes.
        </p>
      </div>
    );
  }

  const inn1 = highlights.filter((h) => h.innings === 1);
  const inn2 = highlights.filter((h) => h.innings === 2);

  const renderGroup = (label: string, items: InningsHighlight[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#C8FF00] flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" />
          {label}
        </h4>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {items.map((h) => (
            <div
              key={`${h.cycleNumber}-${h.innings}-${h.rankOrder}`}
              className="rounded-2xl border border-white/[0.08] bg-[#12161C] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-[10px] font-bold text-[#687382]">
                  #{h.rankOrder}
                </span>
                <span className="rounded-full bg-[#C8FF00]/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#C8FF00]">
                  {h.statBadge}
                </span>
              </div>
              <h5 className="mt-2 font-display text-sm font-bold text-white leading-snug">
                {h.title}
              </h5>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9AA4B2]">
                {h.summary}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {renderGroup('Innings 1 Highlights', inn1)}
      {renderGroup('Innings 2 Highlights', inn2)}
    </div>
  );
}
