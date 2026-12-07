import { defineConfig } from 'vitest/config';

// DB integration tests share one disposable database (TEST_DATABASE_URL), so files run serially.
export default defineConfig({ test: { fileParallelism: false } });
