import { describe, expect, it } from 'vitest';
import { apiEnvSchema, parseEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

describe('apiEnvSchema', () => {
  it('applies defaults', () => {
    const env = parseEnv(apiEnvSchema, valid);
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
  });

  it('coerces PORT', () => {
    expect(parseEnv(apiEnvSchema, { ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(() => parseEnv(apiEnvSchema, { ...valid, DATABASE_URL: 'mysql://x' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('never echoes secret values in errors', () => {
    const secret = 'postgres-but-not-a-url-s3cr3t';
    try {
      parseEnv(apiEnvSchema, { ...valid, DATABASE_URL: secret });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).not.toContain(secret);
    }
  });

  describe('admin auth', () => {
    const gh = {
      ...valid,
      STACK: 'staging',
      ADMIN_AUTH: 'github',
      PUBLIC_ORIGIN: 'https://staging.example.test',
      ADMIN_GITHUB_CLIENT_ID: 'Iv23abcdefgh',
      ADMIN_GITHUB_CLIENT_SECRET: 'x'.repeat(40),
      ADMIN_GITHUB_IDS: '1,22',
      CODE_PEPPER: 'p'.repeat(40),
      CODE_ENC_KEY: 'e'.repeat(40),
    };

    it('Google sign-in: all three settings together, lowercased emails, only with github', () => {
      const google = {
        ADMIN_GOOGLE_CLIENT_ID: '123456789012-abc123def456.apps.googleusercontent.com',
        ADMIN_GOOGLE_CLIENT_SECRET: 'G'.repeat(30),
        ADMIN_GOOGLE_EMAILS: 'Partner@Example.test, other@example.test',
      };
      expect(parseEnv(apiEnvSchema, { ...gh, ...google }).ADMIN_GOOGLE_EMAILS).toEqual([
        'partner@example.test',
        'other@example.test',
      ]);
      expect(() =>
        parseEnv(apiEnvSchema, { ...gh, ADMIN_GOOGLE_CLIENT_ID: google.ADMIN_GOOGLE_CLIENT_ID }),
      ).toThrow(/ADMIN_GOOGLE_CLIENT_ID/);
      expect(() =>
        parseEnv(apiEnvSchema, { ...gh, ...google, ADMIN_GOOGLE_EMAILS: 'not-an-email' }),
      ).toThrow(/ADMIN_GOOGLE_EMAILS/);
      expect(() =>
        parseEnv(apiEnvSchema, { ...valid, STACK: 'pr-3', ADMIN_AUTH: 'fake', ...google }),
      ).toThrow(/needs ADMIN_AUTH=github/);
    });

    it('defaults to off', () => {
      expect(parseEnv(apiEnvSchema, valid).ADMIN_AUTH).toBe('off');
    });

    it('parses the GitHub allowlist into numbers', () => {
      expect(parseEnv(apiEnvSchema, gh).ADMIN_GITHUB_IDS).toEqual([1, 22]);
    });

    it.each(['staging', 'production'])('refuses fake login on %s', (STACK) => {
      expect(() => parseEnv(apiEnvSchema, { ...valid, STACK, ADMIN_AUTH: 'fake' })).toThrow(
        /ADMIN_AUTH/,
      );
    });

    it('allows fake login on previews', () => {
      expect(
        parseEnv(apiEnvSchema, { ...valid, STACK: 'pr-17', ADMIN_AUTH: 'fake' }).ADMIN_AUTH,
      ).toBe('fake');
    });

    it('requires client id, secret and allowlist for github', () => {
      expect(() =>
        parseEnv(apiEnvSchema, { ...gh, ADMIN_GITHUB_CLIENT_SECRET: undefined }),
      ).toThrow(/CLIENT_SECRET/);
      expect(() => parseEnv(apiEnvSchema, { ...gh, ADMIN_GITHUB_IDS: undefined })).toThrow(
        /ADMIN_GITHUB_IDS/,
      );
      expect(() => parseEnv(apiEnvSchema, { ...gh, ADMIN_GITHUB_IDS: 'ocrews' })).toThrow(
        /ADMIN_GITHUB_IDS/,
      );
    });

    it('requires https outside local', () => {
      expect(() =>
        parseEnv(apiEnvSchema, { ...gh, PUBLIC_ORIGIN: 'http://staging.example.test' }),
      ).toThrow(/PUBLIC_ORIGIN/);
    });
  });

  describe('code secrets', () => {
    const k1 = 'a'.repeat(64);
    const k2 = 'b'.repeat(64);
    it.each(['staging', 'production'])('are required on %s', (STACK) => {
      expect(() => parseEnv(apiEnvSchema, { ...valid, STACK })).toThrow(/CODE_PEPPER/);
      expect(
        parseEnv(apiEnvSchema, { ...valid, STACK, CODE_PEPPER: k1, CODE_ENC_KEY: k2 }).STACK,
      ).toBe(STACK);
    });
    it('are optional on previews', () => {
      expect(parseEnv(apiEnvSchema, { ...valid, STACK: 'pr-3' }).CODE_PEPPER).toBeUndefined();
    });
    it('must differ and be long enough', () => {
      expect(() => parseEnv(apiEnvSchema, { ...valid, CODE_PEPPER: k1, CODE_ENC_KEY: k1 })).toThrow(
        /CODE_ENC_KEY/,
      );
      expect(() => parseEnv(apiEnvSchema, { ...valid, CODE_PEPPER: 'short' })).toThrow(
        /CODE_PEPPER/,
      );
    });
  });
});
