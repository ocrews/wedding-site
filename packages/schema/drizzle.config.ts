import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations from src/db/schema.ts into ./migrations (committed).
// `pnpm --filter @wedding/schema db:generate` needs no database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './migrations',
  strict: true,
});
