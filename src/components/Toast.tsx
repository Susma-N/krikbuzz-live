'use client';

import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 lg:bottom-5"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const tone =
          t.kind === 'error'
            ? 'border-[#FF3B5C]/40 bg-[#1B1216]/95 text-[#FFD1D9]'
            : t.kind === 'success'
              ? 'border-[#C8FF00]/40 bg-[#141A12]/95 text-[#E8FF99]'
              : 'border-white/15 bg-[#181D25]/95 text-white';

        const Icon =
          t.kind === 'error'
            ? AlertCircle
            : t.kind === 'success'
              ? CheckCircle2
              : Info;

        return (
          <div
            key={t.id}
            className={`animate-ball-pop flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-xl backdrop-blur-md ${tone}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1 leading-snug">{t.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 opacity-65 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
