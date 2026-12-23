import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseAdapter, DbClient, QueryResult } from './adapter.js';

function loadNodeSqlite(): NodeSqliteModule {
  // Works seamlessly in both CommonJS (dist-server) and ESM (Next.js / tsx) on Node 22.5+/24+/26+
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) => unknown;
  };
  if (typeof proc.getBuiltinModule === 'function') {
    const mod = proc.getBuiltinModule('node:sqlite');
    if (mod) return mod as NodeSqliteModule;
  }
  // Fallback for older runtimes supporting createRequire or global require
  const dynamicRequire = Function('return require')() as (id: string) => unknown;
  return dynamicRequire('node:sqlite') as NodeSqliteModule;
}

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}

interface SqliteDatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (filePath: string) => SqliteDatabaseSync;
}

const SQLITE_SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  avatar_color TEXT NOT NULL DEFAULT '#C8FF00',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  short_title TEXT NOT NULL,
  venue TEXT NOT NULL,
  city TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'T20',
  overs_limit INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'innings_break', 'completed')),
  team_home_code TEXT NOT NULL,
  team_home_name TEXT NOT NULL,
  team_home_color TEXT NOT NULL,
  team_away_code TEXT NOT NULL,
  team_away_name TEXT NOT NULL,
  team_away_color TEXT NOT NULL,
  toss_summary TEXT NOT NULL DEFAULT '',
  current_innings INTEGER NOT NULL DEFAULT 1 CHECK (current_innings IN (1, 2)),
  cycle_number INTEGER NOT NULL DEFAULT 1,
  last_seq INTEGER NOT NULL DEFAULT 0,
  result_summary TEXT,
  state_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS balls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_in_over INTEGER NOT NULL CHECK (ball_in_over BETWEEN 0 AND 6),
  over_label TEXT NOT NULL,
  is_legal INTEGER NOT NULL DEFAULT 1,
  is_free_hit INTEGER NOT NULL DEFAULT 0,
  runs_off_bat INTEGER NOT NULL DEFAULT 0,
  extra_type TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  extra_runs INTEGER NOT NULL DEFAULT 0,
  total_runs INTEGER NOT NULL DEFAULT 0,
  is_wicket INTEGER NOT NULL DEFAULT 0,
  wicket_type TEXT,
  batter_out TEXT,
  striker TEXT NOT NULL,
  non_striker TEXT NOT NULL,
  bowler TEXT NOT NULL,
  batting_team_code TEXT NOT NULL,
  bowling_team_code TEXT NOT NULL,
  innings_runs INTEGER NOT NULL,
  innings_wickets INTEGER NOT NULL,
  innings_legal_balls INTEGER NOT NULL,
  run_rate REAL NOT NULL DEFAULT 0,
  event_label TEXT NOT NULL,
  commentary TEXT NOT NULL DEFAULT '',
  commentary_source TEXT NOT NULL DEFAULT 'template' CHECK (commentary_source IN ('template', 'gemini')),
  created_at TEXT NOT NULL,
  UNIQUE (match_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls (match_id, cycle_number, innings, over_number);

CREATE TABLE IF NOT EXISTS predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored')),
  actual_runs INTEGER,
  actual_bucket TEXT CHECK (actual_bucket IN ('0-5', '6-10', '11+')),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  scored_at TEXT,
  UNIQUE (match_id, user_id, cycle_number, innings, over_number)
);
CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions (match_id, cycle_number, innings, over_number, status);
CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions (match_id, user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  user_role TEXT NOT NULL DEFAULT 'fan' CHECK (user_role IN ('fan', 'admin')),
  avatar_color TEXT NOT NULL DEFAULT '#C8FF00',
  message TEXT NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('approved', 'flagged')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS innings_highlights (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  rank_order INTEGER NOT NULL CHECK (rank_order BETWEEN 1 AND 3),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  stat_badge TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'template' CHECK (source IN ('template', 'gemini')),
  created_at TEXT NOT NULL,
  UNIQUE (match_id, cycle_number, innings, rank_order)
);
`;

function convertPgPlaceholders(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  // Replace $1, $2, ... in order, supporting repeated references to the same index.
  const orderedParams: unknown[] = [];
  const converted = sql.replace(/\$(\d+)/g, (_, idxStr: string) => {
    const idx = Number(idxStr) - 1;
    const raw = params[idx];
    if (typeof raw === 'boolean') {
      orderedParams.push(raw ? 1 : 0);
    } else if (raw === undefined) {
      orderedParams.push(null);
    } else {
      orderedParams.push(raw);
    }
    return '?';
  });
  return { sql: converted, params: orderedParams };
}

export class SqliteAdapter implements DatabaseAdapter {
  readonly mode = 'sqlite' as const;
  private db: SqliteDatabaseSync | null = null;
  private inTransaction = false;
  private txQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async init(): Promise<void> {
    if (this.db) return;
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    }
    const { DatabaseSync } = loadNodeSqlite();
    this.db = new DatabaseSync(this.filePath);
    this.db.exec(SQLITE_SCHEMA);
  }

  private getDb(): SqliteDatabaseSync {
    if (!this.db) {
      throw new Error('SqliteAdapter not initialized');
    }
    return this.db;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    const db = this.getDb();
    const { sql: convertedSql, params: convertedParams } = convertPgPlaceholders(sql, params);
    const trimmed = convertedSql.trim();
    const upper = trimmed.toUpperCase();
    const returnsRows =
      upper.startsWith('SELECT') ||
      upper.startsWith('WITH') ||
      upper.includes('RETURNING ');

    const stmt = db.prepare(convertedSql);
    if (returnsRows) {
      const rows = stmt.all(...convertedParams) as T[];
      return { rows, rowCount: rows.length };
    }
    const info = stmt.run(...convertedParams);
    return { rows: [], rowCount: Number(info.changes ?? 0) };
  }

  async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
    // Serialize concurrent transactions safely on the single synchronous SQLite connection.
    const run = async (): Promise<T> => {
      const db = this.getDb();
      if (this.inTransaction) {
        return fn(this);
      }
      db.exec('BEGIN IMMEDIATE');
      this.inTransaction = true;
      try {
        const result = await fn(this);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore rollback error if transaction already closed
        }
        throw err;
      } finally {
        this.inTransaction = false;
      }
    };

    const next = this.txQueue.then(run, run);
    this.txQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.query<{ ok: number }>('SELECT 1 AS ok');
      return res.rows[0]?.ok === 1;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
