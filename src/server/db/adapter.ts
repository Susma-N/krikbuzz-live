/**
 * Database adapter abstraction allowing seamless operation on:
 * - PostgreSQL / Supabase (production via DATABASE_URL)
 * - Persistent local SQLite via Node built-in node:sqlite (zero-config dev/tests)
 *
 * All queries are parameterized ($1, $2, ...), converted to `?` automatically
 * by the SQLite adapter. Transactions are fully supported on both engines.
 */

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DatabaseAdapter extends DbClient {
  readonly mode: 'postgres' | 'sqlite';
  init(): Promise<void>;
  withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}
