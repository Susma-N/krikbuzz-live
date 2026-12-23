import { getConfig } from '../config.js';
import type { DatabaseAdapter } from './adapter.js';
import { PostgresAdapter } from './postgres-adapter.js';
import { SqliteAdapter } from './sqlite-adapter.js';

const globalForDb = globalThis as unknown as {
  __krikbuzzDb?: DatabaseAdapter;
  __krikbuzzDbInit?: Promise<DatabaseAdapter>;
};

export async function getDb(): Promise<DatabaseAdapter> {
  if (globalForDb.__krikbuzzDb) {
    return globalForDb.__krikbuzzDb;
  }
  if (!globalForDb.__krikbuzzDbInit) {
    globalForDb.__krikbuzzDbInit = (async () => {
      const config = getConfig();
      const adapter: DatabaseAdapter = config.databaseUrl
        ? new PostgresAdapter(config.databaseUrl)
        : new SqliteAdapter(config.sqlitePath);
      await adapter.init();
      globalForDb.__krikbuzzDb = adapter;
      return adapter;
    })();
  }
  return globalForDb.__krikbuzzDbInit;
}

/** Used in automated tests to inject an isolated in-memory database. */
export function setDbForTest(adapter: DatabaseAdapter | null): void {
  globalForDb.__krikbuzzDb = adapter ?? undefined;
  globalForDb.__krikbuzzDbInit = adapter ? Promise.resolve(adapter) : undefined;
}
