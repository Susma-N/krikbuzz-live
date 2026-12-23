import { getConfig } from './config.js';
import { getSimulator } from './cricket/simulator.js';
import { getDb } from './db/index.js';
import { seedDatabase } from './db/seed.js';

const globalForBoot = globalThis as unknown as {
  __krikbuzzBootPromise?: Promise<void>;
};

export interface BootstrapOptions {
  startSimulator?: boolean;
}

/**
 * Ensures DB schema, seed data (including permanent 'demo' match + admin account),
 * and optionally the continuous ball simulator are initialized exactly once.
 */
export async function ensureBootstrapped(options: BootstrapOptions = {}): Promise<void> {
  if (!globalForBoot.__krikbuzzBootPromise) {
    globalForBoot.__krikbuzzBootPromise = (async () => {
      await getDb();
      await seedDatabase();
    })();
  }
  await globalForBoot.__krikbuzzBootPromise;

  const config = getConfig();
  if (options.startSimulator && config.simulatorEnabled) {
    const sim = getSimulator();
    if (!sim.isRunning('demo')) {
      sim.startContinuous('demo', config.simulatorIntervalMs);
    }
  }
}

export function resetBootstrapForTest(): void {
  globalForBoot.__krikbuzzBootPromise = undefined;
}
