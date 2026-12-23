import type { BallEvent, MatchSummary } from '../../lib/types.js';
import { buildTemplateCommentary, generateGeminiCommentary } from '../ai/commentary.js';
import { generateInningsHighlights } from '../ai/highlights.js';
import { getConfig } from '../config.js';
import {
  getLeaderboard,
  getMatchById,
  getRecentCycleBalls,
  recordBallTransaction,
  resetMatchCycle,
  saveInningsHighlights,
  updateBallCommentary,
} from '../db/repository.js';
import { getRealtimeBus } from '../realtime/bus.js';
import { generateRealisticDelivery, type DeliveryInput } from './engine.js';

/**
 * Persistent, concurrency-safe cricket ball simulator.
 * - Uses an in-flight lock per match so overlapping timer ticks never create duplicate deliveries.
 * - Uses DB transactions + UNIQUE(match_id, seq) so restarts NEVER collide or reset seq numbers.
 * - Commentary AI & innings highlights run asynchronously and NEVER block ball delivery.
 */
class MatchSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private inFlight = new Set<string>();
  private cycleRestartTimers = new Map<string, NodeJS.Timeout>();

  isRunning(matchId: string): boolean {
    return this.timers.has(matchId);
  }

  getRunningMatches(): string[] {
    return Array.from(this.timers.keys());
  }

  /**
   * Simulates a single delivery (random or explicit custom delivery for tests/admin),
   * commits it atomically, publishes over WebSocket/Socket.IO immediately, and kicks off
   * non-blocking AI commentary / highlights / leaderboard updates.
   */
  async simulateOneBall(
    matchId: string,
    customDelivery?: DeliveryInput
  ): Promise<{ ball: BallEvent; match: MatchSummary; scoredPredictionsCount: number }> {
    if (this.inFlight.has(matchId)) {
      throw new Error(`Simulation step already in flight for match '${matchId}'`);
    }
    this.inFlight.add(matchId);

    try {
      let current = await getMatchById(matchId);
      if (!current) {
        throw new Error(`Match '${matchId}' not found`);
      }

      // If previous demo cycle finished, seamlessly start a new cycle while keeping seq monotonic
      if (current.status === 'completed') {
        current = await resetMatchCycle(matchId);
        getRealtimeBus().publish(matchId, {
          type: 'match_state',
          matchId,
          match: current,
        });
      }

      const delivery =
        customDelivery ??
        generateRealisticDelivery(current.state, current.currentInnings, current.oversLimit);

      // Zero-latency instant template commentary (AI upgrade runs asynchronously!)
      const tempCommentary = buildTemplateCommentary({
        type: 'ball',
        matchId,
        cycleNumber: current.cycleNumber,
        innings: current.currentInnings,
        overNumber:
          Math.floor(
            ((current.currentInnings === 1
              ? current.state.innings1
              : current.state.innings2
            )?.legalBalls ?? 0) / 6
          ) + 1,
        ballInOver: 0,
        overLabel: '0.0',
        isLegal: delivery.extraType !== 'wide' && delivery.extraType !== 'noball',
        isFreeHit: current.state.freeHitNext,
        runsOffBat: delivery.runsOffBat ?? 0,
        extraType: delivery.extraType ?? null,
        extraRuns: delivery.extraRuns ?? 0,
        totalRuns: delivery.runsOffBat ?? 0,
        isWicket: Boolean(delivery.isWicket),
        wicketType: delivery.wicketType ?? null,
        batterOut: delivery.isWicket ? current.state.striker : null,
        striker: current.state.striker,
        nonStriker: current.state.nonStriker,
        bowler: current.state.bowler,
        battingTeamCode:
          (current.currentInnings === 1
            ? current.state.innings1
            : current.state.innings2
          )?.battingTeam.code ?? current.teamHome.code,
        bowlingTeamCode:
          (current.currentInnings === 1
            ? current.state.innings1
            : current.state.innings2
          )?.bowlingTeam.code ?? current.teamAway.code,
        inningsRuns:
          (current.currentInnings === 1
            ? current.state.innings1
            : current.state.innings2
          )?.runs ?? 0,
        inningsWickets:
          (current.currentInnings === 1
            ? current.state.innings1
            : current.state.innings2
          )?.wickets ?? 0,
        inningsLegalBalls:
          (current.currentInnings === 1
            ? current.state.innings1
            : current.state.innings2
          )?.legalBalls ?? 0,
        runRate: 0,
        eventLabel: '',
        seq: current.lastSeq + 1,
      });

      const txResult = await recordBallTransaction(matchId, delivery, tempCommentary);
      // Generate accurate commentary using exact normalized ball fields from engine
      const finalTemplate = buildTemplateCommentary(txResult.ball);
      txResult.ball.commentary = finalTemplate;
      void updateBallCommentary(matchId, txResult.ball.seq, finalTemplate, 'template').catch(() => {});

      const bus = getRealtimeBus();
      // IMMEDIATELY broadcast ball event — never wait on Gemini!
      bus.publish(matchId, txResult.ball);

      // Fire-and-forget Gemini commentary enhancement
      this.enqueueCommentaryUpgrade(txResult.ball);

      // Broadcast updated leaderboard whenever an over completes
      if (txResult.engineResult.overCompleted && txResult.actualOverBucket !== null) {
        const oc = txResult.engineResult.overCompleted;
        const actualRuns = txResult.actualOverRuns ?? oc.runs;
        const actualBucket = txResult.actualOverBucket;
        void getLeaderboard(matchId)
          .then((entries) => {
            bus.publish(matchId, {
              type: 'leaderboard',
              matchId,
              innings: oc.innings,
              overNumber: oc.overNumber,
              actualRuns,
              actualBucket,
              entries,
            });
          })
          .catch(() => {});
      }

      // Generate exactly 3 grounded innings highlights when an innings concludes
      if (txResult.engineResult.inningsEnded) {
        const endedInnings = txResult.engineResult.inningsEnded.innings;
        this.enqueueInningsHighlights(txResult.match, endedInnings);
      }

      // For permanent 'demo' match, schedule a clean new match cycle after a brief celebration pause
      if (matchId === 'demo' && txResult.engineResult.matchCompleted) {
        this.scheduleDemoCycleRestart(matchId, 12_000);
      }

      return {
        ball: txResult.ball,
        match: txResult.match,
        scoredPredictionsCount: txResult.scoredPredictionsCount,
      };
    } finally {
      this.inFlight.delete(matchId);
    }
  }

  private enqueueCommentaryUpgrade(ball: BallEvent): void {
    void (async () => {
      try {
        const upgraded = await generateGeminiCommentary(ball);
        if (!upgraded) return;
        await updateBallCommentary(ball.matchId, ball.seq, upgraded, 'gemini');
        getRealtimeBus().publish(ball.matchId, {
          type: 'commentary',
          matchId: ball.matchId,
          seq: ball.seq,
          commentary: upgraded,
          source: 'gemini',
        });
      } catch {
        // Non-critical: template commentary already persisted & delivered
      }
    })();
  }

  private enqueueInningsHighlights(match: MatchSummary, inningsNum: 1 | 2): void {
    void (async () => {
      try {
        const balls = await getRecentCycleBalls(match.id, match.cycleNumber, 400);
        const generated = await generateInningsHighlights(match, inningsNum, balls);
        const saved = await saveInningsHighlights(match.id, match.cycleNumber, inningsNum, generated);
        getRealtimeBus().publish(match.id, {
          type: 'innings_highlights',
          matchId: match.id,
          cycleNumber: match.cycleNumber,
          innings: inningsNum,
          highlights: saved,
        });
      } catch {
        // Non-critical background highlight error
      }
    })();
  }

  private scheduleDemoCycleRestart(matchId: string, delayMs: number): void {
    const existing = this.cycleRestartTimers.get(matchId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.cycleRestartTimers.delete(matchId);
      void (async () => {
        try {
          const match = await getMatchById(matchId);
          if (match && match.status === 'completed' && !match.state.simulatorPaused) {
            const reset = await resetMatchCycle(matchId);
            getRealtimeBus().publish(matchId, {
              type: 'match_state',
              matchId,
              match: reset,
            });
          }
        } catch {
          // Will retry on next tick
        }
      })();
    }, delayMs);

    if (typeof timer.unref === 'function') timer.unref();
    this.cycleRestartTimers.set(matchId, timer);
  }

  startContinuous(matchId: string, intervalMs?: number): void {
    if (this.timers.has(matchId)) return;
    const config = getConfig();
    const delay = Math.max(200, Math.min(3000, intervalMs ?? config.simulatorIntervalMs));

    const timer = setInterval(() => {
      if (this.inFlight.has(matchId)) return;
      void (async () => {
        try {
          const match = await getMatchById(matchId);
          if (!match) {
            this.stop(matchId);
            return;
          }
          if (match.state.simulatorPaused) return;
          if (match.status === 'completed') return;
          await this.simulateOneBall(matchId);
        } catch (err) {
          console.error(`[Simulator:${matchId}] tick error:`, err instanceof Error ? err.message : err);
        }
      })();
    }, delay);

    if (typeof timer.unref === 'function') timer.unref();
    this.timers.set(matchId, timer);

    // Recover completed, unpaused matches on startup/reload without resetting paused matches
    void (async () => {
      try {
        const match = await getMatchById(matchId);
        if (!match) {
          this.stop(matchId);
          return;
        }
        if (!this.timers.has(matchId)) return;
        if (match.state.simulatorPaused) return;
        if (match.status === 'completed' && !this.cycleRestartTimers.has(matchId)) {
          this.scheduleDemoCycleRestart(matchId, 12_000);
        }
      } catch (err) {
        console.error(
          `[Simulator:${matchId}] startup recovery check error:`,
          err instanceof Error ? err.message : err
        );
      }
    })();
  }

  stop(matchId: string): void {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
    const restartTimer = this.cycleRestartTimers.get(matchId);
    if (restartTimer) {
      clearTimeout(restartTimer);
      this.cycleRestartTimers.delete(matchId);
    }
  }

  stopAll(): void {
    for (const id of Array.from(this.timers.keys())) {
      this.stop(id);
    }
  }
}

const globalForSim = globalThis as unknown as {
  __krikbuzzSimulator?: MatchSimulator;
};

export function getSimulator(): MatchSimulator {
  if (!globalForSim.__krikbuzzSimulator) {
    globalForSim.__krikbuzzSimulator = new MatchSimulator();
  }
  return globalForSim.__krikbuzzSimulator;
}
