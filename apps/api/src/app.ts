import cookie from '@fastify/cookie';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { HealthResponse, ReadyResponse } from '@wedding/schema';
import { type AdminDeps, adminRoutes } from './admin/routes.js';

/** A dependency the API needs before it can serve traffic. Must resolve or throw. */
export type ReadinessCheck = () => Promise<void>;

export interface AppDeps {
  version: string;
  checks: Record<string, ReadinessCheck>;
  admin?: AdminDeps;
}

const CHECK_TIMEOUT_MS = 2000;

function withTimeout(p: Promise<void>, ms: number): Promise<void> {
  return Promise.race([
    p,
    new Promise<void>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms).unref()),
  ]);
}

/**
 * Request log shape: method + path only. Query strings carry OAuth codes and, later, household
 * codes, so they are never logged; neither are headers, cookies or bodies.
 */
export const reqSerializer = (req: { method: string; url: string; id: string }) => ({
  id: req.id,
  method: req.method,
  path: req.url.split('?')[0],
});

export function buildApp(deps: AppDeps, opts: FastifyServerOptions = {}) {
  const base = opts.logger ?? {};
  const app = Fastify({
    ...opts,
    logger:
      typeof base === 'object'
        ? { ...base, serializers: { ...base.serializers, req: reqSerializer } }
        : base,
  });

  void app.register(cookie);
  if (deps.admin) {
    const admin = deps.admin;
    void app.after(() => adminRoutes(app, admin));
  }

  // Liveness: process is up. No dependency checks, so orchestrators don't restart on a DB blip.
  app.get('/healthz', async (): Promise<HealthResponse> => ({
    status: 'ok',
    service: 'api',
    version: deps.version,
  }));

  // Readiness: dependencies reachable. Returns 503 with per-check status (no error details).
  app.get('/readyz', async (_req, reply) => {
    const entries = await Promise.all(
      Object.entries(deps.checks).map(async ([name, check]) => {
        try {
          await withTimeout(check(), CHECK_TIMEOUT_MS);
          return [name, 'ok'] as const;
        } catch (err) {
          app.log.warn({ check: name, err }, 'readiness check failed');
          return [name, 'error'] as const;
        }
      }),
    );
    const checks = Object.fromEntries(entries);
    const ok = entries.every(([, s]) => s === 'ok');
    const body: ReadyResponse = { status: ok ? 'ok' : 'error', checks };
    return reply.code(ok ? 200 : 503).send(body);
  });

  return app;
}
