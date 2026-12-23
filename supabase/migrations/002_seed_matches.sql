-- ============================================================================
-- Krikbuzz Live — Seed Matches (Idempotent)
-- Permanent demo match with ID 'demo' plus two companion fixture cards.
-- ============================================================================

INSERT INTO matches (
  id, title, short_title, venue, city, format, overs_limit, status,
  team_home_code, team_home_name, team_home_color,
  team_away_code, team_away_name, team_away_color,
  toss_summary, current_innings, cycle_number, last_seq
) VALUES
(
  'demo',
  'Mumbai Blaze vs Bengaluru Pulse',
  'MUM vs BLR',
  'Wankhede Night Arena',
  'Mumbai',
  'T20',
  20,
  'live',
  'MUM',
  'Mumbai Blaze',
  '#00E5FF',
  'BLR',
  'Bengaluru Pulse',
  '#FF3B5C',
  'Mumbai Blaze won the toss and elected to bat first',
  1,
  1,
  0
),
(
  'che-del',
  'Chennai Surge vs Delhi Strikers',
  'CHE vs DEL',
  'Marina Coastal Stadium',
  'Chennai',
  'T20',
  20,
  'upcoming',
  'CHE',
  'Chennai Surge',
  '#FFB020',
  'DEL',
  'Delhi Strikers',
  '#60A5FA',
  'Toss scheduled 30 minutes before start',
  1,
  1,
  0
),
(
  'hyd-kol',
  'Hyderabad Royals vs Kolkata Titans',
  'HYD vs KOL',
  'Deccan Floodlight Ground',
  'Hyderabad',
  'T20',
  20,
  'upcoming',
  'HYD',
  'Hyderabad Royals',
  '#A855F7',
  'KOL',
  'Kolkata Titans',
  '#C8FF00',
  'Toss scheduled 30 minutes before start',
  1,
  1,
  0
)
ON CONFLICT (id) DO NOTHING;
