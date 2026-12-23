import { NextResponse } from 'next/server';
import type { HealthResponse } from '@/lib/types';
import { isGeminiConfigured } from '@/server/ai/gemini';
import { ensureBootstrapped } from '@/server/bootstrap';
import { getConfig } from '@/server/config';
import { getSimulator } from '@/server/cricket/simulator';
import { getDb } from '@/server/db';
import { getRealtimeBus } from '@/server/realtime/bus';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureBootstrapped();
  const config = getConfig();
  const db = await getDb();
  const connected = await db.ping();
  const sim = getSimulator();
  const bus = getRealtimeBus();

  const payload: HealthResponse = {
    status: connected ? 'ok' : 'degraded',
    service: 'krikbuzz-live',
    version: '1.0.0',
    database: {
      mode: db.mode,
      connected,
    },
    ai: {
      provider: isGeminiConfigured() ? 'gemini' : 'local-fallback',
      configured: isGeminiConfigured(),
      model: config.geminiModel,
    },
    simulator: {
      enabled: config.simulatorEnabled,
      intervalMs: config.simulatorIntervalMs,
      runningMatches: sim.getRunningMatches(),
    },
    realtime: {
      connectedClients: bus.getClientCount(),
      redisEnabled: Boolean(config.redisUrl),
    },
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload, { status: connected ? 200 : 503 });
}
