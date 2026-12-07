import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { runMigrations } from '../db/migrate.js';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const MIGRATIONS = fileURLToPath(
  new URL('../../../../packages/schema/migrations', import.meta.url),
);

/** Wipes the disposable test database and applies every migration. */
export async function freshDb(): Promise<{
  pool: pg.Pool;
  db: NodePgDatabase;
  migrations: string;
}> {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
  await pool.query(
    'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public',
  );
  await runMigrations(pool, MIGRATIONS);
  return { pool, db: drizzle({ client: pool }), migrations: MIGRATIONS };
}
