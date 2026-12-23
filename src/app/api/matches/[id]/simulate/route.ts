import { NextResponse } from 'next/server';
import { requireRole } from '@/server/auth/middleware';
import { ensureBootstrapped } from '@/server/bootstrap';
import { getConfig } from '@/server/config';
import { getSimulator } from '@/server/cricket/simulator';
import {
  getMatchById,
  resetMatchCycle,
  setMatchSimulatorPaused,
} from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { getRealtimeBus } from '@/server/realtime/bus';
import { simulateSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

/**
 * ADMIN-ONLY endpoint to control live match simulation:
 * - step: bowl 1 delivery immediately
 * - burst: bowl N deliveries sequentially (1..12)
 * - custom: bowl a specific delivery (wide/noball/bye/legbye/wicket/runs)
 * - start: start/resume continuous simulator
 * - pause: pause continuous simulator
 * - reset: start a fresh match cycle while keeping monotonic seq numbers
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureBootstrapped();
    const auth = await requireRole(req, 'admin');
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const match = await getMatchById(id);
    if (!match) {
      return NextResponse.json(
        { error: `Match '${id}' not found`, code: 'MATCH_NOT_FOUND' },
        { status: 404 }
      );
    }

    let rawBody: unknown = {};
    try {
      const text = await req.text();
      rawBody = text ? JSON.parse(text) : {};
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body', code: 'INVALID_JSON' },
        { status: 400 }
      );
    }

    const input = simulateSchema.parse(rawBody);
    const sim = getSimulator();
    const config = getConfig();
    const bus = getRealtimeBus();

    if (input.action === 'pause') {
      sim.stop(id);
      const updated = await setMatchSimulatorPaused(id, true);
      bus.publish(id, { type: 'match_state', matchId: id, match: updated });
      return NextResponse.json({
        action: 'pause',
        running: false,
        match: updated,
      });
    }

    if (input.action === 'start') {
      await setMatchSimulatorPaused(id, false);
      sim.startContinuous(id, config.simulatorIntervalMs);
      const updated = await getMatchById(id);
      if (updated) {
        bus.publish(id, { type: 'match_state', matchId: id, match: updated });
      }
      return NextResponse.json({
        action: 'start',
        running: true,
        intervalMs: config.simulatorIntervalMs,
        match: updated,
      });
    }

    if (input.action === 'reset') {
      const reset = await resetMatchCycle(id);
      bus.publish(id, { type: 'match_state', matchId: id, match: reset });
      return NextResponse.json({
        action: 'reset',
        match: reset,
      });
    }

    if (input.action === 'custom' && input.delivery) {
      const res = await sim.simulateOneBall(id, input.delivery);
      return NextResponse.json({
        action: 'custom',
        balls: [res.ball],
        ball: res.ball,
        scoredPredictionsCount: res.scoredPredictionsCount,
        match: res.match,
      });
    }

    if (input.action === 'burst') {
      const count = input.count ?? 6;
      const balls = [];
      let latestMatch = match;
      let totalScored = 0;
      for (let i = 0; i < count; i++) {
        const res = await sim.simulateOneBall(id);
        balls.push(res.ball);
        latestMatch = res.match;
        totalScored += res.scoredPredictionsCount;
      }
      return NextResponse.json({
        action: 'burst',
        count: balls.length,
        balls,
        ball: balls[balls.length - 1],
        scoredPredictionsCount: totalScored,
        match: latestMatch,
      });
    }

    // Default: step 1 delivery
    const res = await sim.simulateOneBall(id);
    return NextResponse.json({
      action: 'step',
      ball: res.ball,
      balls: [res.ball],
      scoredPredictionsCount: res.scoredPredictionsCount,
      match: res.match,
    });
  } catch (err) {
    return handleApiError(err, 'POST /api/matches/:id/simulate');
  }
}
