'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ClipboardList,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  Award,
} from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import { connectMatchSocket, type ConnectionState } from '@/lib/socket-client';
import type {
  AuthUser,
  BallEvent,
  ChatMessage,
  InningsHighlight,
  LeaderboardEntry,
  MatchSummary,
  PredictionRecord,
} from '@/lib/types';
import { AdminPanel } from './AdminPanel';
import { AskPanel } from './AskPanel';
import { AuthModal } from './AuthModal';
import { BallFeed } from './BallFeed';
import { ChatPanel } from './ChatPanel';
import { HighlightsPanel } from './HighlightsPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { Navbar } from './Navbar';
import { PredictionPanel } from './PredictionPanel';
import { Scoreboard } from './Scoreboard';
import { ScorecardPanel } from './ScorecardPanel';
import { ToastContainer, type ToastMessage } from './Toast';

type LeftTab = 'commentary' | 'scorecard' | 'highlights';
type RightTab = 'predict' | 'chat' | 'ask' | 'board';
type MobileTab = 'live' | 'predict' | 'chat' | 'ask' | 'board';

function computeNextOpenOver(match: MatchSummary): { innings: 1 | 2; overNumber: number } {
  if (match.status === 'innings_break') {
    return { innings: 2, overNumber: 1 };
  }
  const inn = match.currentInnings === 2 ? match.state.innings2 : match.state.innings1;
  if (!inn || inn.legalBalls === 0) {
    return { innings: match.currentInnings, overNumber: 1 };
  }
  const overNum = Math.floor(inn.legalBalls / 6) + 1;
  if (inn.legalBalls % 6 === 0 && match.state.currentOverBalls.length === 0) {
    return { innings: match.currentInnings, overNumber: overNum };
  }
  return { innings: match.currentInnings, overNumber: overNum + 1 };
}

export function MatchCentre({ initialMatchId = 'demo' }: { initialMatchId?: string }) {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState(initialMatchId);
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [highlights, setHighlights] = useState<InningsHighlight[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [lastSeq, setLastSeq] = useState(0);
  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const userRef = useRef<AuthUser | null>(null);
  const loadTokenRef = useRef(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const [flashKind, setFlashKind] = useState<'four' | 'six' | 'wicket' | null>(null);
  const [replayBanner, setReplayBanner] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>('commentary');
  const [rightTab, setRightTab] = useState<RightTab>('predict');
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: 'login' | 'signup' }>({
    open: false,
    mode: 'login',
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastCounter = useRef(0);
  const [boardLoading, setBoardLoading] = useState(false);

  const notify = useCallback((kind: 'success' | 'error' | 'info', text: string) => {
    const id = ++toastCounter.current;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const ingestBall = useCallback((ball: BallEvent, isLiveBurst = true) => {
    if (seenSeqsRef.current.has(ball.seq)) return;
    seenSeqsRef.current.add(ball.seq);

    if (ball.seq > lastSeqRef.current) {
      lastSeqRef.current = ball.seq;
      setLastSeq(ball.seq);
    }

    setBalls((prev) => {
      if (prev.some((b) => b.seq === ball.seq)) return prev;
      return [ball, ...prev].slice(0, 120);
    });

    if (ball.match) {
      setMatch(ball.match);
    }

    if (isLiveBurst) {
      if (ball.isWicket) {
        setFlashKind('wicket');
        setTimeout(() => setFlashKind(null), 900);
      } else if (ball.runsOffBat === 6) {
        setFlashKind('six');
        setTimeout(() => setFlashKind(null), 900);
      } else if (ball.runsOffBat === 4) {
        setFlashKind('four');
        setTimeout(() => setFlashKind(null), 800);
      }
    }
  }, []);

  const loadAll = useCallback(
    async (matchId: string) => {
      const token = ++loadTokenRef.current;
      setLoading(true);
      setLoadError(null);
      seenSeqsRef.current.clear();
      lastSeqRef.current = 0;
      setLastSeq(0);

      try {
        const [meRes, matchesRes, bundle] = await Promise.all([
          apiClient.me().catch(() => ({ user: null })),
          apiClient.listMatches(),
          apiClient.getMatchBundle(matchId),
        ]);
        const initialSince = Math.max(0, bundle.match.lastSeq - 120);
        const ballsRes = await apiClient.getBallsSince(matchId, initialSince);

        if (token !== loadTokenRef.current) return;

        setUser(meRes.user);
        setMatches(matchesRes.matches);
        setMatch(bundle.match);
        setHighlights(bundle.highlights);
        setLeaderboard(bundle.leaderboard);
        setChat(bundle.chat);
        setMyPredictions(bundle.myPredictions);

        const initialBalls = [...ballsRes.balls].sort((a, b) => b.seq - a.seq);
        for (const b of ballsRes.balls) {
          seenSeqsRef.current.add(b.seq);
          if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
        }
        setLastSeq(lastSeqRef.current);
        setBalls(initialBalls.slice(0, 120));
      } catch (err) {
        if (token !== loadTokenRef.current) return;
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load match data right now.'
        );
      } finally {
        if (token === loadTokenRef.current) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadAll(activeMatchId);
  }, [activeMatchId, loadAll]);

  // Real-time Socket.IO connection with sequence-based missed-ball replay
  useEffect(() => {
    if (loading || loadError || !match) return;

    const disconnect = connectMatchSocket(activeMatchId, {
      getLastSeq: () => lastSeqRef.current,
      onStatus: (st) => setConnection(st),
      onBall: (ball) => ingestBall(ball, true),
      onCommentary: (ev) => {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === ev.seq
              ? { ...b, commentary: ev.commentary, commentarySource: ev.source }
              : b
          )
        );
      },
      onChat: (msg) => {
        setChat((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg].slice(-80);
        });
      },
      onMatchState: (nextMatch) => {
        setMatch((prev) => {
          if (prev && prev.id === nextMatch.id && nextMatch.cycleNumber > prev.cycleNumber) {
            setHighlights([]);
          }
          return nextMatch;
        });
        setMatches((prev) =>
          prev.map((m) => (m.id === nextMatch.id ? nextMatch : m))
        );
      },
      onHighlights: (ev) => {
        setHighlights((prev) => {
          const filtered = prev.filter(
            (h) => !(h.cycleNumber === ev.cycleNumber && h.innings === ev.innings)
          );
          return [...filtered, ...ev.highlights];
        });
        notify('info', `Innings ${ev.innings} highlights generated!`);
      },
      onLeaderboard: (ev) => {
        setLeaderboard(ev.entries);
        // Refresh personal predictions so awarded points appear immediately
        if (userRef.current) {
          void apiClient
            .getMatchBundle(activeMatchId)
            .then((b) => setMyPredictions(b.myPredictions))
            .catch(() => {});
        }
        notify(
          'info',
          `Over ${ev.overNumber} scored (${ev.actualRuns} runs • bucket ${ev.actualBucket})!`
        );
      },
      onReplayComplete: (ev) => {
        if (ev.replayedCount > 0) {
          setReplayBanner(
            `Synced ${ev.replayedCount} missed deliver${ev.replayedCount === 1 ? 'y' : 'ies'} (seq #${ev.since + 1} → #${ev.latestSeq})`
          );
          setTimeout(() => setReplayBanner(null), 5000);
        }
      },
    });

    return disconnect;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMatchId, loading, loadError, Boolean(match)]);

  const refreshLeaderboard = async () => {
    setBoardLoading(true);
    try {
      const res = await apiClient.getLeaderboard(activeMatchId);
      setLeaderboard(res.leaderboard);
    } catch {
      notify('error', 'Failed to refresh leaderboard.');
    } finally {
      setBoardLoading(false);
    }
  };

  const handleAuthenticated = async (authedUser: AuthUser) => {
    setUser(authedUser);
    notify('success', `Signed in as ${authedUser.displayName}`);
    try {
      const bundle = await apiClient.getMatchBundle(activeMatchId);
      setMyPredictions(bundle.myPredictions);
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await apiClient.logout();
    setUser(null);
    setMyPredictions([]);
    notify('info', 'Signed out');
  };

  const nextOpenOver = match
    ? computeNextOpenOver(match)
    : { innings: 1 as const, overNumber: 1 };

  const rightContent = (tab: RightTab) => {
    if (!match) return null;
    if (tab === 'predict') {
      return (
        <PredictionPanel
          match={match}
          nextOpenOver={nextOpenOver}
          user={user}
          myPredictions={myPredictions}
          onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
          onRequireAuth={() => setAuthModal({ open: true, mode: 'login' })}
          onNotify={notify}
        />
      );
    }
    if (tab === 'chat') {
      return (
        <ChatPanel
          matchId={activeMatchId}
          messages={chat}
          user={user}
          onMessageSent={(msg) =>
            setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
          }
          onRequireAuth={() => setAuthModal({ open: true, mode: 'login' })}
        />
      );
    }
    if (tab === 'ask') {
      return <AskPanel matchId={activeMatchId} />;
    }
    return (
      <LeaderboardPanel
        entries={leaderboard}
        currentUser={user}
        onRefresh={() => void refreshLeaderboard()}
        loading={boardLoading}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={(id) => {
          setActiveMatchId(id);
          setReplayBanner(null);
        }}
        connection={connection}
        lastSeq={lastSeq}
        user={user}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        onLogout={() => void handleLogout()}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:pb-10">
        {loading ? (
          <div className="space-y-4">
            <div className="h-56 animate-pulse rounded-3xl border border-white/[0.06] bg-[#12161C]" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="h-24 animate-pulse rounded-2xl bg-[#12161C]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[#12161C]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[#12161C]" />
              </div>
              <div className="h-96 animate-pulse rounded-3xl bg-[#12161C] lg:col-span-5" />
            </div>
          </div>
        ) : loadError || !match ? (
          <div className="mx-auto mt-16 max-w-md rounded-3xl border border-[#FF3B5C]/30 bg-[#12161C] p-8 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-[#FF3B5C]" />
            <h2 className="mt-4 font-display text-xl font-bold text-white">
              Could not load match centre
            </h2>
            <p className="mt-2 text-sm text-[#9AA4B2]">
              {loadError || 'Match data is unavailable.'}
            </p>
            <button
              type="button"
              onClick={() => void loadAll(activeMatchId)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#C8FF00] px-5 py-2.5 text-sm font-bold text-[#0B0D10] hover:bg-[#D8FF4D]"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Top Scoreboard Hero */}
            <Scoreboard
              match={match}
              latestBall={balls[0] ?? null}
              flashKind={flashKind}
              replayBanner={replayBanner}
            />

            {/* Main 2-column Desktop / Tabbed Mobile Layout */}
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* LEFT: Commentary / Scorecard / Highlights */}
              <div
                className={`space-y-4 lg:col-span-7 ${
                  mobileTab === 'live' ? 'block' : 'hidden lg:block'
                }`}
              >
                <div
                  role="tablist"
                  aria-label="Match details view"
                  className="flex items-center gap-1.5 rounded-2xl border border-white/[0.07] bg-[#12161C] p-1"
                >
                  {(
                    [
                      { id: 'commentary', label: 'Ball-by-Ball', icon: Activity },
                      { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
                      { id: 'highlights', label: 'Highlights', icon: Award },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = leftTab === t.id;
                    return (
                      <button
                        key={t.id}
                        role="tab"
                        aria-selected={active}
                        type="button"
                        onClick={() => setLeftTab(t.id)}
                        className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                          active
                            ? 'bg-[#202733] text-[#C8FF00] shadow'
                            : 'text-[#9AA4B2] hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{t.label}</span>
                        {t.id === 'highlights' && highlights.length > 0 && (
                          <span className="rounded-full bg-[#C8FF00]/20 px-1.5 text-[9px] font-bold text-[#C8FF00]">
                            {highlights.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {leftTab === 'commentary' && (
                  <BallFeed balls={balls} loading={false} />
                )}
                {leftTab === 'scorecard' && <ScorecardPanel match={match} />}
                {leftTab === 'highlights' && <HighlightsPanel highlights={highlights} />}
              </div>

              {/* RIGHT: Predictions / Chat / Ask AI / Leaderboard / Admin */}
              <div className="space-y-4 lg:col-span-5">
                {user?.role === 'admin' && (
                  <AdminPanel
                    match={match}
                    onMatchUpdate={(m) => setMatch(m)}
                    onNotify={notify}
                  />
                )}

                {/* Desktop interactive hub */}
                <div className="hidden lg:block rounded-3xl border border-white/[0.08] bg-[#12161C]/90 p-4 shadow-xl">
                  <div
                    role="tablist"
                    aria-label="Interactive match hub"
                    className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-[#0B0D10] p-1 border border-white/[0.05]"
                  >
                    {(
                      [
                        { id: 'predict', label: 'Predict', icon: Target },
                        { id: 'chat', label: 'Chat', icon: MessageSquare },
                        { id: 'ask', label: 'Ask AI', icon: Sparkles },
                        { id: 'board', label: 'Board', icon: Trophy },
                      ] as const
                    ).map((t) => {
                      const Icon = t.icon;
                      const active = rightTab === t.id;
                      return (
                        <button
                          key={t.id}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setRightTab(t.id)}
                          className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition ${
                            active
                              ? 'bg-[#202733] text-[#C8FF00]'
                              : 'text-[#9AA4B2] hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {rightContent(rightTab)}
                </div>

                {/* Mobile selected tab content */}
                {mobileTab !== 'live' && (
                  <div className="lg:hidden rounded-3xl border border-white/[0.08] bg-[#12161C] p-4">
                    {rightContent(mobileTab)}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#0B0D10]/95 backdrop-blur-xl lg:hidden safe-pb"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1.5">
          {(
            [
              { id: 'live', label: 'Live', icon: Activity },
              { id: 'predict', label: 'Predict', icon: Target },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'ask', label: 'Ask AI', icon: Sparkles },
              { id: 'board', label: 'Board', icon: Trophy },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  active ? 'text-[#C8FF00]' : 'text-[#9AA4B2]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModal.open}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onAuthenticated={(u) => void handleAuthenticated(u)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
