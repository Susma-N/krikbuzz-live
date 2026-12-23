import { hashPassword } from '../auth/password.js';
import { getConfig } from '../config.js';
import { createInitialMatchState } from '../cricket/engine.js';
import { getDb } from './index.js';
import { createUser, findUserByEmail } from './repository.js';

interface SeedMatchDef {
  id: string;
  title: string;
  shortTitle: string;
  venue: string;
  city: string;
  oversLimit: number;
  status: 'live' | 'upcoming';
  home: { code: string; name: string; color: string };
  away: { code: string; name: string; color: string };
  tossSummary: string;
}

const SEED_MATCHES: SeedMatchDef[] = [
  {
    id: 'demo',
    title: 'Mumbai Blaze vs Bengaluru Pulse',
    shortTitle: 'MUM vs BLR',
    venue: 'Wankhede Night Arena',
    city: 'Mumbai',
    oversLimit: 20,
    status: 'live',
    home: { code: 'MUM', name: 'Mumbai Blaze', color: '#00E5FF' },
    away: { code: 'BLR', name: 'Bengaluru Pulse', color: '#FF3B5C' },
    tossSummary: 'Mumbai Blaze won the toss and elected to bat first',
  },
  {
    id: 'che-del',
    title: 'Chennai Surge vs Delhi Strikers',
    shortTitle: 'CHE vs DEL',
    venue: 'Marina Coastal Stadium',
    city: 'Chennai',
    oversLimit: 20,
    status: 'upcoming',
    home: { code: 'CHE', name: 'Chennai Surge', color: '#FFB020' },
    away: { code: 'DEL', name: 'Delhi Strikers', color: '#60A5FA' },
    tossSummary: 'Toss scheduled 30 minutes before start',
  },
  {
    id: 'hyd-kol',
    title: 'Hyderabad Royals vs Kolkata Titans',
    shortTitle: 'HYD vs KOL',
    venue: 'Deccan Floodlight Ground',
    city: 'Hyderabad',
    oversLimit: 20,
    status: 'upcoming',
    home: { code: 'HYD', name: 'Hyderabad Royals', color: '#A855F7' },
    away: { code: 'KOL', name: 'Kolkata Titans', color: '#C8FF00' },
    tossSummary: 'Toss scheduled 30 minutes before start',
  },
];

let seeded = false;

export async function seedDatabase(): Promise<void> {
  if (seeded) return;
  const db = await getDb();
  const config = getConfig();
  const now = new Date().toISOString();

  // Seed matches idempotently — never overwrite an existing 'demo' match state!
  for (const m of SEED_MATCHES) {
    const exists = await db.query(`SELECT id FROM matches WHERE id = $1`, [m.id]);
    if (exists.rows.length > 0) continue;

    const initialState = createInitialMatchState(m.home, m.away);
    await db.query(
      `INSERT INTO matches (
        id, title, short_title, venue, city, format, overs_limit, status,
        team_home_code, team_home_name, team_home_color,
        team_away_code, team_away_name, team_away_color,
        toss_summary, current_innings, cycle_number, last_seq, state_json, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, 'T20', $6, $7,
        $8, $9, $10,
        $11, $12, $13,
        $14, 1, 1, 0, $15, $16, $17
      )`,
      [
        m.id, m.title, m.shortTitle, m.venue, m.city, m.oversLimit, m.status,
        m.home.code, m.home.name, m.home.color,
        m.away.code, m.away.name, m.away.color,
        m.tossSummary, JSON.stringify(initialState), now, now,
      ]
    );
  }

  // Seed admin user idempotently — never overwrite an existing admin or fall back to a default password
  const adminExisting = await findUserByEmail(config.seedAdminEmail);
  if (!adminExisting) {
    if (!config.seedAdminPassword) {
      if (config.isProduction) {
        throw new Error(
          'SEED_ADMIN_PASSWORD environment variable must be explicitly set to create a new admin account in production.'
        );
      }
      console.warn(
        `[Seed] Skipping admin account creation for ${config.seedAdminEmail}: SEED_ADMIN_PASSWORD is not configured.`
      );
    } else {
      const passwordHash = await hashPassword(config.seedAdminPassword);
      await createUser({
        email: config.seedAdminEmail,
        displayName: 'Match Control Admin',
        passwordHash,
        role: 'admin',
      });
    }
  }

  seeded = true;
}

export function resetSeedFlagForTest(): void {
  seeded = false;
}
