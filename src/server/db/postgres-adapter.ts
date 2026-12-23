import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import type { DatabaseAdapter, DbClient, QueryResult } from './adapter.js';

export class PostgresAdapter implements DatabaseAdapter {
  readonly mode = 'postgres' as const;
  private pool: Pool;
  private initialized = false;

  constructor(databaseUrl: string) {
    const isLocal =
      databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    // Apply idempotent migrations automatically if present
    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    if (fs.existsSync(migrationsDir)) {
      const files = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      for (const file of files) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        await this.pool.query(sql);
      }
    }
    this.initialized = true;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    const result = await this.pool.query(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? 0,
    };
  }

  async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
    const pgClient = await this.pool.connect();
    try {
      await pgClient.query('BEGIN');
      const wrapped: DbClient = {
        async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const result = await pgClient.query(sql, params);
          return {
            rows: result.rows as R[],
            rowCount: result.rowCount ?? 0,
          };
        },
      };
      const value = await fn(wrapped);
      await pgClient.query('COMMIT');
      return value;
    } catch (err) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.pool.query('SELECT 1 AS ok');
      return res.rows.length > 0;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
