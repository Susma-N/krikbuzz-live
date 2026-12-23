import crypto from 'node:crypto';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  appUrl: string;
  jwtSecret: string;
  seedAdminEmail: string;
  seedAdminPassword: string | null;
  databaseUrl: string;
  sqlitePath: string;
  geminiApiKey: string;
  geminiModel: string;
  simulatorEnabled: boolean;
  simulatorIntervalMs: number;
  redisUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
}

let cachedConfig: AppConfig | null = null;
let ephemeralDevSecret: string | null = null;

function resolveJwtSecret(isProduction: boolean): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (isProduction) {
    throw new Error(
      'JWT_SECRET environment variable must be set (minimum 16 characters) in production.'
    );
  }
  if (!ephemeralDevSecret) {
    // Deterministic within a dev session process if JWT_SECRET is omitted,
    // preferring a stable value derived from cwd so restarts during local dev
    // don't immediately invalidate cookies unnecessarily.
    ephemeralDevSecret =
      envSecret ||
      crypto
        .createHash('sha256')
        .update(`krikbuzz-live-local-dev:${process.cwd()}`)
        .digest('hex');
  }
  return ephemeralDevSecret;
}

export function getConfig(): AppConfig {
  if (cachedConfig) return cachedConfig;

  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const intervalRaw = Number(process.env.SIMULATOR_INTERVAL_MS || '2800');
  // Ensure at least one delivery every 3 seconds when enabled (capped safely between 200ms and 3000ms)
  const simulatorIntervalMs = Number.isFinite(intervalRaw)
    ? Math.max(200, Math.min(3000, intervalRaw))
    : 2800;

  cachedConfig = {
    port: Number(process.env.PORT || '3000'),
    nodeEnv,
    isProduction,
    appUrl: process.env.APP_URL || 'http://localhost:3000',
    jwtSecret: resolveJwtSecret(isProduction),
    seedAdminEmail: (process.env.SEED_ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase(),
    seedAdminPassword: process.env.SEED_ADMIN_PASSWORD?.trim() || null,
    databaseUrl: (process.env.DATABASE_URL || '').trim(),
    sqlitePath: path.resolve(
      process.cwd(),
      process.env.SQLITE_PATH || './data/krikbuzz.sqlite'
    ),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim(),
    simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
    simulatorIntervalMs,
    redisUrl: (process.env.REDIS_URL || '').trim(),
    supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim(),
    supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(),
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  };

  return cachedConfig;
}

/** Reset cached config (used in tests). */
export function resetConfigCache(): void {
  cachedConfig = null;
}
