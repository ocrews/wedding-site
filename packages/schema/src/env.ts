import { z } from 'zod';

const logLevel = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

/** 12-factor config: every service validates its environment at boot and fails fast. */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: logLevel.default('info'),
});

export const apiEnvSchema = baseEnvSchema
  .extend({
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    /** local | staging | production | pr-N. Fake seed data is only ever loaded outside production. */
    STACK: z
      .string()
      .regex(/^(local|test|staging|production|pr-\d{1,5})$/)
      .default('local'),
    /** Apply pending migrations before listening (single api instance; guarded by an advisory lock). */
    MIGRATE_ON_BOOT: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /** Where the SQL migrations live. Defaults to ../migrations next to the bundled dist/. */
    MIGRATIONS_DIR: z.string().optional(),
    /** Public origin browsers use (https://staging.example.com). Used for OAuth redirects + CSRF checks. */
    PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
    /**
     * Admin sign-in: `github` (real), `fake` (one-click test admin; previews and local only), `off`.
     * See ADR-0003.
     */
    ADMIN_AUTH: z.enum(['github', 'fake', 'off']).default('off'),
    ADMIN_GITHUB_CLIENT_ID: z
      .string()
      .regex(/^[A-Za-z0-9._-]{8,64}$/)
      .optional(),
    ADMIN_GITHUB_CLIENT_SECRET: z.string().min(20).optional(),
    /**
     * Household code secrets (random, >= 32 chars each). CODE_PEPPER keys the lookup digest;
     * CODE_ENC_KEY encrypts codes so admins can reprint slips. NEVER change in production once
     * slips are printed. pr-N/local/test stacks fall back to fixed dev keys when unset.
     */
    CODE_PEPPER: z.string().min(32).optional(),
    CODE_ENC_KEY: z.string().min(32).optional(),
    /** Guest sessions last until this date (set it to the day after the wedding). Default: 180 days. */
    GUEST_SESSION_UNTIL: z.iso.date().optional(),
    /**
     * Cloudflare Turnstile (an invisible "are you human" check) for code sign-in. With both set,
     * a browser must pass it after a couple of wrong codes, or when wrong codes spike site-wide.
     * Unset: no challenge (stricter per-address limits during a spike instead).
     */
    TURNSTILE_SITE_KEY: z.string().min(10).max(100).optional(),
    TURNSTILE_SECRET_KEY: z.string().min(10).max(200).optional(),
    /** Origin printed on slips and in their QR codes (production: the launch domain). */
    SLIP_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
    /**
     * Photo storage (ADR-0013). With all four PHOTOS_S3_* set, photos go to that private
     * S3-compatible bucket (R2 on staging/production). Otherwise they're kept on disk in
     * PHOTOS_DIR (local, tests, previews).
     */
    PHOTOS_S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    PHOTOS_S3_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .optional(),
    PHOTOS_S3_ACCESS_KEY_ID: z.string().min(8).optional(),
    PHOTOS_S3_SECRET_ACCESS_KEY: z.string().min(16).optional(),
    PHOTOS_DIR: z.string().default('./data/photos'),
    /**
     * Optional "Sign in with Google" for admin (ADR-0014), alongside GitHub (ADMIN_AUTH=github).
     * ADMIN_GOOGLE_EMAILS: comma-separated emails allowed in (verified Google accounts only).
     */
    ADMIN_GOOGLE_CLIENT_ID: z
      .string()
      .regex(/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/)
      .optional(),
    ADMIN_GOOGLE_CLIENT_SECRET: z.string().min(20).optional(),
    ADMIN_GOOGLE_EMAILS: z
      .string()
      .optional()
      .transform((v) =>
        v
          ? v
              .split(',')
              .map((e) => e.trim().toLowerCase())
              .filter(Boolean)
          : [],
      )
      .pipe(z.array(z.email())),
    /** Comma-separated numeric GitHub user ids allowed into /admin. */
    ADMIN_GITHUB_IDS: z
      .string()
      .regex(/^\d+(,\d+)*$/, 'comma-separated numeric GitHub user ids')
      .optional()
      .transform((v) => (v ? v.split(',').map(Number) : [])),
  })
  .superRefine((env, ctx) => {
    if (env.ADMIN_AUTH === 'fake' && !/^(local|test|pr-\d+)$/.test(env.STACK)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_AUTH'],
        message: 'fake admin login is only allowed on local, test and pr-N stacks',
      });
    }
    if (env.STACK === 'staging' || env.STACK === 'production') {
      for (const key of ['CODE_PEPPER', 'CODE_ENC_KEY'] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: `required on ${env.STACK}` });
      }
    }
    const google = [
      env.ADMIN_GOOGLE_CLIENT_ID,
      env.ADMIN_GOOGLE_CLIENT_SECRET,
      env.ADMIN_GOOGLE_EMAILS.length ? 'x' : undefined,
    ];
    if (google.some(Boolean) && !google.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_GOOGLE_CLIENT_ID'],
        message:
          'set ADMIN_GOOGLE_CLIENT_ID, ADMIN_GOOGLE_CLIENT_SECRET and ADMIN_GOOGLE_EMAILS together',
      });
    }
    if (google.some(Boolean) && env.ADMIN_AUTH !== 'github') {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_GOOGLE_CLIENT_ID'],
        message: 'Google sign-in needs ADMIN_AUTH=github',
      });
    }
    const s3 = [
      'PHOTOS_S3_ENDPOINT',
      'PHOTOS_S3_BUCKET',
      'PHOTOS_S3_ACCESS_KEY_ID',
      'PHOTOS_S3_SECRET_ACCESS_KEY',
    ] as const;
    if (s3.some((k) => env[k]) && !s3.every((k) => env[k])) {
      for (const k of s3)
        if (!env[k])
          ctx.addIssue({ code: 'custom', path: [k], message: 'set all four PHOTOS_S3_* or none' });
    }
    if (!env.TURNSTILE_SITE_KEY !== !env.TURNSTILE_SECRET_KEY)
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message: 'set both TURNSTILE_* or neither',
      });
    if (env.CODE_PEPPER && env.CODE_PEPPER === env.CODE_ENC_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['CODE_ENC_KEY'],
        message: 'must differ from CODE_PEPPER',
      });
    }
    if (env.ADMIN_AUTH === 'github') {
      for (const key of ['ADMIN_GITHUB_CLIENT_ID', 'ADMIN_GITHUB_CLIENT_SECRET'] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'required when ADMIN_AUTH=github' });
      }
      if (env.ADMIN_GITHUB_IDS.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_GITHUB_IDS'],
          message: 'required when ADMIN_AUTH=github',
        });
      }
      if (!env.PUBLIC_ORIGIN.startsWith('https://') && !/^(local|test)$/.test(env.STACK)) {
        ctx.addIssue({
          code: 'custom',
          path: ['PUBLIC_ORIGIN'],
          message: 'must be https outside local/test',
        });
      }
    }
  });
export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = baseEnvSchema.extend({
  HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
});
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/** Parse env or throw a readable error listing every bad key (values are never echoed). */
export function parseEnv<S extends z.ZodType>(schema: S, source: NodeJS.ProcessEnv): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const keys = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${keys}`);
  }
  return result.data;
}
