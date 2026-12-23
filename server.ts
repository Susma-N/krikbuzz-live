import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { parse } from 'node:url';
import next from 'next';
import { ensureBootstrapped } from './src/server/bootstrap.js';
import { getConfig } from './src/server/config.js';
import { getSimulator } from './src/server/cricket/simulator.js';
import { getDb } from './src/server/db/index.js';
import { attachRealtimeServers } from './src/server/realtime/ws-server.js';

function loadEnvFiles() {
  for (const file of ['.env.local', '.env']) {
    const full = path.resolve(process.cwd(), file);
    if (fs.existsSync(full) && typeof process.loadEnvFile === 'function') {
      try {
        process.loadEnvFile(full);
      } catch {
        // Ignore already-set env parsing errors
      }
    }
  }
}

async function main() {
  loadEnvFiles();
  const config = getConfig();
  const dev = !config.isProduction;
  const app = next({ dev, hostname: '0.0.0.0', port: config.port });
  const handle = app.getRequestHandler();

  await app.prepare();
  await ensureBootstrapped({ startSimulator: config.simulatorEnabled });

  const server = http.createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    // Let Socket.IO handle its own polling requests mounted on /ws
    if (parsedUrl.pathname?.startsWith('/ws') && parsedUrl.query.EIO) {
      return;
    }
    void handle(req, res, parsedUrl);
  });

  const realtime = attachRealtimeServers(server);

  server.listen(config.port, () => {
    const mode = config.databaseUrl ? 'PostgreSQL / Supabase' : `SQLite (${config.sqlitePath})`;
    const aiMode = config.geminiApiKey ? `Gemini (${config.geminiModel})` : 'Local Grounded Fallback';
    console.log('');
    console.log('============================================================');
    console.log('  KRIKBUZZ LIVE — Real-Time Cricket Match Centre');
    console.log('============================================================');
    console.log(`  URL:        http://localhost:${config.port}`);
    console.log(`  WebSocket:  ws://localhost:${config.port}/ws?matchId=demo&since=0`);
    console.log(`  Database:   ${mode}`);
    console.log(`  AI Engine:  ${aiMode}`);
    console.log(`  Simulator:  ${config.simulatorEnabled ? `ON (${config.simulatorIntervalMs}ms/ball)` : 'OFF'}`);
    console.log('============================================================');
    console.log('');
  });

  const shutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}, shutting down Krikbuzz Live gracefully...`);
    getSimulator().stopAll();
    await realtime.close();
    const db = await getDb();
    await db.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
