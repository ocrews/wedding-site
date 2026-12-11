import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import pg from 'pg';
import { apiEnvSchema, parseEnv } from '@wedding/schema';
import { adminUsers, auditLog } from '@wedding/schema/db';
import { githubOAuth } from './admin/github.js';
import { googleOAuth } from './admin/google.js';
import type { AdminAuthConfig, AdminSession } from './admin/routes.js';
import { redisStore } from './admin/store.js';
import { buildApp } from './app.js';
import { DEV_ENC_KEY, DEV_PEPPER, codeCrypto } from './household-code/codes.js';
import { runMigrations } from './db/migrate.js';
import { seedFakeData } from './db/seed.js';
import { fsStorage, s3Storage } from './photos/storage.js';

const env = parseEnv(apiEnvSchema, process.env);

const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5 });
const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
const db = drizzle({ client: pool });

function adminAuth(): AdminAuthConfig {
  switch (env.ADMIN_AUTH) {
    case 'github':
      // parseEnv guarantees these are set when ADMIN_AUTH=github.
      return {
        mode: 'github',
        github: githubOAuth(env.ADMIN_GITHUB_CLIENT_ID!, env.ADMIN_GITHUB_CLIENT_SECRET!),
        allowedGithubIds: env.ADMIN_GITHUB_IDS,
        publicOrigin: env.PUBLIC_ORIGIN,
        // parseEnv guarantees all three Google settings together, or none.
        ...(env.ADMIN_GOOGLE_CLIENT_ID
          ? {
              google: {
                oauth: googleOAuth(env.ADMIN_GOOGLE_CLIENT_ID, env.ADMIN_GOOGLE_CLIENT_SECRET!),
                allowedEmails: env.ADMIN_GOOGLE_EMAILS,
              },
            }
          : {}),
      };
    case 'fake':
      return { mode: 'fake', publicOrigin: env.PUBLIC_ORIGIN };
    default:
      return { mode: 'off' };
  }
}

async function recordLogin(s: AdminSession, requestId: string) {
  await db.transaction(async (tx) => {
    const [row] =
      s.provider === 'google'
        ? await tx
            .insert(adminUsers)
            .values({
              googleSub: s.actor.replace(/^google:/, ''),
              email: s.email ?? null,
              displayName: s.name,
              lastLoginAt: new Date(),
            })
            .onConflictDoUpdate({
              target: adminUsers.googleSub,
              set: { email: s.email ?? null, displayName: s.name, lastLoginAt: sql`now()` },
            })
            .returning({ id: adminUsers.id })
        : await tx
            .insert(adminUsers)
            .values({
              githubUserId: s.githubUserId,
              githubLogin: s.login,
              displayName: s.name,
              lastLoginAt: new Date(),
            })
            .onConflictDoUpdate({
              target: adminUsers.githubUserId,
              set: { githubLogin: s.login, displayName: s.name, lastLoginAt: sql`now()` },
            })
            .returning({ id: adminUsers.id });
    await tx.insert(auditLog).values({
      actorType: 'admin',
      actorId: row?.id ?? null,
      entity: 'admin_session',
      action: 'login',
      after: { provider: s.provider, githubUserId: s.githubUserId, fake: s.fake },
      requestId,
    });
  });
}

// env.ts requires real keys on staging/production; other stacks hold only fake data.
const codes = codeCrypto(env.CODE_PEPPER ?? DEV_PEPPER, env.CODE_ENC_KEY ?? DEV_ENC_KEY);

// Photos (ADR-0013): a private R2 bucket when configured, otherwise a directory (local/previews).
const photoStore =
  env.PHOTOS_S3_ENDPOINT &&
  env.PHOTOS_S3_BUCKET &&
  env.PHOTOS_S3_ACCESS_KEY_ID &&
  env.PHOTOS_S3_SECRET_ACCESS_KEY
    ? s3Storage({
        endpoint: env.PHOTOS_S3_ENDPOINT,
        bucket: env.PHOTOS_S3_BUCKET,
        accessKeyId: env.PHOTOS_S3_ACCESS_KEY_ID,
        secretAccessKey: env.PHOTOS_S3_SECRET_ACCESS_KEY,
      })
    : fsStorage(env.PHOTOS_DIR);

const app = buildApp(
  {
    version: process.env.APP_VERSION ?? 'dev',
    checks: {
      postgres: async () => {
        await pool.query('select 1');
      },
      redis: async () => {
        if (redis.status === 'wait') await redis.connect();
        await redis.ping();
      },
    },
    admin: { auth: adminAuth(), store: redisStore(redis), recordLogin, rateLimitRedis: redis },
    households: {
      db,
      codes,
      slipBaseUrl: env.SLIP_BASE_URL ?? env.PUBLIC_ORIGIN,
      photos: photoStore,
    },
    guest: {
      db,
      codes,
      store: redisStore(redis),
      publicOrigin: env.PUBLIC_ORIGIN,
      sessionUntil: env.GUEST_SESSION_UNTIL
        ? new Date(`${env.GUEST_SESSION_UNTIL}T23:59:59Z`)
        : new Date(Date.now() + 180 * 24 * 3600 * 1000),
      rateLimitRedis: redis,
      photos: photoStore,
      turnstile:
        env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY
          ? { siteKey: env.TURNSTILE_SITE_KEY, secretKey: env.TURNSTILE_SECRET_KEY }
          : undefined,
    },
  },
  { logger: { level: env.LOG_LEVEL, redact: ['req.headers.authorization', 'req.headers.cookie'] } },
);

if (env.MIGRATE_ON_BOOT) {
  // Bundled: dist/index.js → ../migrations (copied into the image). Dev: set MIGRATIONS_DIR.
  const dir = env.MIGRATIONS_DIR ?? fileURLToPath(new URL('../migrations', import.meta.url));
  await runMigrations(pool, dir);
  app.log.info({ stack: env.STACK }, 'migrations applied');
  const seeded = await seedFakeData(db, env.STACK);
  app.log.info(seeded, 'seed');
}
app.log.info({ adminAuth: env.ADMIN_AUTH, admins: env.ADMIN_GITHUB_IDS.length }, 'admin auth');
app.log.info({ photos: photoStore.kind }, 'photo storage');

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: env.HOST, port: env.PORT });
