'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import type { AuthUser, ChatMessage } from '@/lib/types';

export function ChatPanel({
  matchId,
  messages,
  user,
  onMessageSent,
  onRequireAuth,
}: {
  matchId: string;
  messages: ChatMessage[];
  user: AuthUser | null;
  onMessageSent: (msg: ChatMessage) => void;
  onRequireAuth: () => void;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ text: string; blocked?: boolean } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setError(null);
    try {
      const res = await apiClient.sendChat(matchId, clean);
      onMessageSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          text: err.message,
          blocked: err.status === 422,
        });
      } else {
        setError({ text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[430px] flex-col">
      <div className="mb-2 flex items-center justify-between text-[11px] text-[#9AA4B2]">
        <span className="inline-flex items-center gap-1 font-medium text-[#CBD5E1]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#C8FF00]" />
          AI Moderated Live Chat
        </span>
        <span>Max 5 msgs / 10s</span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 space-y-2.5 overflow-y-auto rounded-2xl border border-white/[0.06] bg-[#0B0D10]/70 p-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-[#687382]">
            <MessageSquare className="h-7 w-7 opacity-50" />
            <p className="mt-2 text-xs text-[#9AA4B2]">
              Stadium chat is quiet. Kick off the banter!
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="flex items-start gap-2.5">
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-[#0B0D10]"
                style={{ backgroundColor: m.avatarColor }}
              >
                {m.displayName.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-[#181D25] px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold text-white">
                    {m.displayName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-[#C8FF00]/15 px-1 py-0.5 text-[8px] font-extrabold uppercase text-[#C8FF00]">
                      Admin
                    </span>
                  )}
                  <span className="ml-auto font-mono-num text-[9px] text-[#687382]">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-xs leading-relaxed text-[#E2E8F0]">
                  {m.message}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.blocked
              ? 'border-[#FF3B5C]/40 bg-[#FF3B5C]/12 text-[#FFB5C2]'
              : 'border-[#FFB020]/40 bg-[#FFB020]/10 text-[#FFE2A8]'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={send} className="mt-2.5 flex items-center gap-2">
        <input
          type="text"
          maxLength={400}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team...' : 'Sign in to join fan chat...'}
          aria-label="Chat message"
          className="flex-1 rounded-xl border border-white/10 bg-[#0B0D10] px-3.5 py-2.5 text-xs text-white placeholder-[#687382] focus:border-[#C8FF00] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00] text-[#0B0D10] transition hover:bg-[#D8FF4D] disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
