'use client';

import { LogOut, RefreshCw, ShieldCheck, User, Wifi, WifiOff } from 'lucide-react';
import type { ConnectionState } from '@/lib/socket-client';
import type { AuthUser, MatchSummary } from '@/lib/types';
import { Logo } from './Logo';

export function Navbar({
  matches,
  activeMatchId,
  onSelectMatch,
  connection,
  lastSeq,
  user,
  onOpenAuth,
  onLogout,
}: {
  matches: MatchSummary[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  connection: ConnectionState;
  lastSeq: number;
  user: AuthUser | null;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout: () => void;
}) {
  const connBadge =
    connection === 'live'
      ? {
          icon: <span className="h-2 w-2 rounded-full bg-[#C8FF00] animate-pulse" />,
          label: `LIVE`,
          tone: 'border-[#C8FF00]/30 bg-[#C8FF00]/10 text-[#C8FF00]',
        }
      : connection === 'syncing' || connection === 'connecting'
        ? {
            icon: <RefreshCw className="h-3 w-3 animate-spin" />,
            label: 'SYNCING',
            tone: 'border-[#FFB020]/30 bg-[#FFB020]/10 text-[#FFB020]',
          }
        : {
            icon: <WifiOff className="h-3 w-3" />,
            label: 'OFFLINE',
            tone: 'border-[#FF3B5C]/30 bg-[#FF3B5C]/10 text-[#FF3B5C]',
          };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#0B0D10]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-4 min-w-0">
          <div className="hidden sm:block">
            <Logo />
          </div>
          <div className="sm:hidden">
            <Logo compact />
          </div>

          {matches.length > 0 && (
            <div className="relative">
              <label htmlFor="match-selector" className="sr-only">
                Select match
              </label>
              <select
                id="match-selector"
                value={activeMatchId}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="max-w-[165px] sm:max-w-[230px] truncate rounded-xl border border-white/10 bg-[#12161C] px-3 py-1.5 text-xs sm:text-sm font-medium text-white hover:border-white/20 focus:border-[#C8FF00] focus:outline-none cursor-pointer"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#12161C] text-white">
                    {m.status === 'live' ? '● ' : ''}
                    {m.shortTitle} {m.id === 'demo' ? '(DEMO)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className={`hidden md:inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold tracking-wider ${connBadge.tone}`}
            title={`WebSocket status: ${connection}. Last sequence received: ${lastSeq}`}
          >
            {connBadge.icon}
            <span>{connBadge.label}</span>
            <span className="font-mono-num opacity-75">#{lastSeq}</span>
          </div>

          <div
            className={`inline-flex md:hidden items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold ${connBadge.tone}`}
          >
            {connection === 'live' ? <Wifi className="h-3 w-3" /> : connBadge.icon}
            <span className="font-mono-num">#{lastSeq}</span>
          </div>

          {user ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#12161C] py-1 pl-1.5 pr-3">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold text-[#0B0D10]"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate text-xs font-semibold text-white">
                  {user.displayName}
                </span>
                {user.role === 'admin' && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#C8FF00]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#C8FF00]">
                    <ShieldCheck className="h-2.5 w-2.5" />
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-xl border border-white/10 bg-[#12161C] p-2 text-[#9AA4B2] transition hover:border-white/25 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 py-2 text-xs font-bold text-[#0B0D10] transition hover:bg-[#D8FF4D]"
            >
              <User className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
