import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import pg from 'pg';
import { apiEnvSchema, parseEnv } from '@wedding/schema';
import { buildApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { seedFakeData } from './db/seed.js';

const env = parseEnv(apiEnvSchema, process.env);

const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5 });
const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });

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
  },
  { logger: { level: env.LOG_LEVEL, redact: ['req.headers.authorization', 'req.headers.cookie'] } },
);

if (env.MIGRATE_ON_BOOT) {
  // Bundled: dist/index.js → ../migrations (copied into the image). Dev: set MIGRATIONS_DIR.
  const dir = env.MIGRATIONS_DIR ?? fileURLToPath(new URL('../migrations', import.meta.url));
  await runMigrations(pool, dir);
  app.log.info({ stack: env.STACK }, 'migrations applied');
  const seeded = await seedFakeData(drizzle({ client: pool }), env.STACK);
  app.log.info(seeded, 'seed');
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await Promise.allSettled([pool.end(), redis.quit()]);
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: env.HOST, port: env.PORT });
