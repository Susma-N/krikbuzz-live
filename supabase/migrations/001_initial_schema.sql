-- ============================================================================
-- Krikbuzz Live — Initial PostgreSQL / Supabase Schema Migration
-- Run this migration via Supabase CLI or SQL Editor.
-- All write operations from the server use DATABASE_URL / service_role inside
-- transactions. Row Level Security (RLS) restricts public anon reads safely.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Users & Auth
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  avatar_color TEXT NOT NULL DEFAULT '#C8FF00',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (LOWER(email));

-- ----------------------------------------------------------------------------
-- Matches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  short_title TEXT NOT NULL,
  venue TEXT NOT NULL,
  city TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'T20',
  overs_limit INTEGER NOT NULL DEFAULT 20 CHECK (overs_limit BETWEEN 1 AND 50),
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
  state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- Ball-by-ball events (STRICT monotonic sequence per match)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS balls (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_in_over INTEGER NOT NULL CHECK (ball_in_over BETWEEN 0 AND 6),
  over_label TEXT NOT NULL,
  is_legal BOOLEAN NOT NULL DEFAULT TRUE,
  is_free_hit BOOLEAN NOT NULL DEFAULT FALSE,
  runs_off_bat INTEGER NOT NULL DEFAULT 0 CHECK (runs_off_bat >= 0),
  extra_type TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  extra_runs INTEGER NOT NULL DEFAULT 0 CHECK (extra_runs >= 0),
  total_runs INTEGER NOT NULL DEFAULT 0 CHECK (total_runs >= 0),
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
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
  run_rate NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  event_label TEXT NOT NULL,
  commentary TEXT NOT NULL DEFAULT '',
  commentary_source TEXT NOT NULL DEFAULT 'template' CHECK (commentary_source IN ('template', 'gemini')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_balls_match_seq UNIQUE (match_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls (match_id, cycle_number, innings, over_number);

-- ----------------------------------------------------------------------------
-- Next-over run predictions (one per user per over per cycle)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS predictions (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored')),
  actual_runs INTEGER,
  actual_bucket TEXT CHECK (actual_bucket IN ('0-5', '6-10', '11+')),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scored_at TIMESTAMPTZ,
  CONSTRAINT uq_prediction_user_over UNIQUE (match_id, user_id, cycle_number, innings, over_number)
);

CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions (match_id, cycle_number, innings, over_number, status);
CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions (match_id, user_id);

-- ----------------------------------------------------------------------------
-- Fan Chat Messages (only moderation-approved messages are persisted)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  user_role TEXT NOT NULL DEFAULT 'fan' CHECK (user_role IN ('fan', 'admin')),
  avatar_color TEXT NOT NULL DEFAULT '#C8FF00',
  message TEXT NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('approved', 'flagged')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Innings Highlights (exactly 3 generated per innings end)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS innings_highlights (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  rank_order INTEGER NOT NULL CHECK (rank_order BETWEEN 1 AND 3),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  stat_badge TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'template' CHECK (source IN ('template', 'gemini')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_highlights_match_innings_rank UNIQUE (match_id, cycle_number, innings, rank_order)
);

-- ----------------------------------------------------------------------------
-- Leaderboard view (aggregated safely from scored predictions)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW match_leaderboard AS
SELECT
  p.match_id,
  p.user_id,
  u.display_name,
  u.avatar_color,
  SUM(p.points_awarded)::INTEGER AS total_points,
  COUNT(*)::INTEGER AS total_predictions,
  COUNT(*) FILTER (WHERE p.status = 'scored')::INTEGER AS scored_predictions,
  COUNT(*) FILTER (WHERE p.points_awarded = 10)::INTEGER AS exact_hits,
  COUNT(*) FILTER (WHERE p.points_awarded = 3)::INTEGER AS adjacent_hits,
  CASE
    WHEN COUNT(*) FILTER (WHERE p.status = 'scored') = 0 THEN 0
    ELSE ROUND(
      (COUNT(*) FILTER (WHERE p.points_awarded = 10)::NUMERIC * 100.0) /
      COUNT(*) FILTER (WHERE p.status = 'scored'),
      1
    )
  END AS accuracy_pct
FROM predictions p
JOIN users u ON u.id = p.user_id
GROUP BY p.match_id, p.user_id, u.display_name, u.avatar_color;

-- ----------------------------------------------------------------------------
-- Row Level Security (Supabase best practice)
-- Server uses service_role/DATABASE_URL; anon can read public match data only.
-- ----------------------------------------------------------------------------
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE balls ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE innings_highlights ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Public read matches" ON matches FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Public read balls" ON balls FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Public read highlights" ON innings_highlights FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Public read approved chat" ON chat_messages FOR SELECT USING (moderation_status = 'approved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
