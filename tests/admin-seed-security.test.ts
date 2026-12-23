import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { hashPassword, verifyPassword } from '../src/server/auth/password.js';
import { getConfig, resetConfigCache } from '../src/server/config.js';
import { setDbForTest } from '../src/server/db/index.js';
import { createUser, findUserByEmail, getMatchById } from '../src/server/db/repository.js';
import { resetSeedFlagForTest, seedDatabase } from '../src/server/db/seed.js';
import { SqliteAdapter } from '../src/server/db/sqlite-adapter.js';

const envWithMutableNodeEnv = process.env as Record<string, string | undefined>;
const ORIGINAL_NODE_ENV = envWithMutableNodeEnv.NODE_ENV;
const ORIGINAL_JWT_SECRET = process.env.JWT_SECRET;
const ORIGINAL_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL;
const ORIGINAL_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;

afterEach(() => {
  if (ORIGINAL_NODE_ENV === undefined) delete envWithMutableNodeEnv.NODE_ENV;
  else envWithMutableNodeEnv.NODE_ENV = ORIGINAL_NODE_ENV;

  if (ORIGINAL_JWT_SECRET === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = ORIGINAL_JWT_SECRET;

  if (ORIGINAL_ADMIN_EMAIL === undefined) delete process.env.SEED_ADMIN_EMAIL;
  else process.env.SEED_ADMIN_EMAIL = ORIGINAL_ADMIN_EMAIL;

  if (ORIGINAL_ADMIN_PASSWORD === undefined) delete process.env.SEED_ADMIN_PASSWORD;
  else process.env.SEED_ADMIN_PASSWORD = ORIGINAL_ADMIN_PASSWORD;

  resetConfigCache();
  resetSeedFlagForTest();
  setDbForTest(null);
});

describe('Admin Seed Password Security', () => {
  it('never returns a hardcoded default admin password when unset or whitespace', () => {
    envWithMutableNodeEnv.NODE_ENV = 'development';
    delete process.env.SEED_ADMIN_PASSWORD;
    resetConfigCache();
    assert.equal(getConfig().seedAdminPassword, null);

    process.env.SEED_ADMIN_PASSWORD = '   ';
    resetConfigCache();
    assert.equal(getConfig().seedAdminPassword, null);
  });

  it('fails safely in production when SEED_ADMIN_PASSWORD is missing and no admin exists', async () => {
    envWithMutableNodeEnv.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a-strong-production-jwt-secret-12345';
    process.env.SEED_ADMIN_EMAIL = 'admin@krikbuzz.live';
    delete process.env.SEED_ADMIN_PASSWORD;
    resetConfigCache();
    resetSeedFlagForTest();

    const db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);

    try {
      await assert.rejects(
        () => seedDatabase(),
        /SEED_ADMIN_PASSWORD.*production/i
      );
      const admin = await findUserByEmail('admin@krikbuzz.live');
      assert.equal(admin, null);
    } finally {
      await db.close();
    }
  });

  it('skips admin creation with a warning in development when SEED_ADMIN_PASSWORD is unset', async () => {
    envWithMutableNodeEnv.NODE_ENV = 'development';
    process.env.SEED_ADMIN_EMAIL = 'admin@krikbuzz.live';
    delete process.env.SEED_ADMIN_PASSWORD;
    resetConfigCache();
    resetSeedFlagForTest();

    const db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);

    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };

    try {
      await seedDatabase();
      const admin = await findUserByEmail('admin@krikbuzz.live');
      assert.equal(admin, null);
      assert.ok(warnings.some((w) => w.includes('SEED_ADMIN_PASSWORD')));
      // Normal local seeding (e.g. demo match) still completes cleanly
      const demo = await getMatchById('demo');
      assert.ok(demo);
    } finally {
      console.warn = originalWarn;
      await db.close();
    }
  });

  it('preserves an existing admin account and password in both dev and production', async () => {
    const existingPassword = 'ExistingStrongAdminPassword!42';
    const existingHash = await hashPassword(existingPassword);

    const db = new SqliteAdapter(':memory:');
    await db.init();
    setDbForTest(db);

    try {
      await createUser({
        email: 'admin@krikbuzz.live',
        displayName: 'Original Admin',
        passwordHash: existingHash,
        role: 'admin',
      });

      // Production with missing SEED_ADMIN_PASSWORD still succeeds and keeps existing admin intact
      envWithMutableNodeEnv.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'a-strong-production-jwt-secret-12345';
      process.env.SEED_ADMIN_EMAIL = 'admin@krikbuzz.live';
      delete process.env.SEED_ADMIN_PASSWORD;
      resetConfigCache();
      resetSeedFlagForTest();

      await seedDatabase();

      // Re-seeding with a different password must NOT overwrite the existing admin password
      process.env.SEED_ADMIN_PASSWORD = 'DifferentReplacementPassword!99';
      resetConfigCache();
      resetSeedFlagForTest();

      await seedDatabase();

      const admin = await findUserByEmail('admin@krikbuzz.live');
      assert.ok(admin);
      assert.equal(admin.displayName, 'Original Admin');
      assert.equal(admin.role, 'admin');
      assert.equal(admin.passwordHash, existingHash);
      assert.equal(await verifyPassword(existingPassword, admin.passwordHash), true);
      assert.equal(await verifyPassword('DifferentReplacementPassword!99', admin.passwordHash), false);
    } finally {
      await db.close();
    }
  });
});
