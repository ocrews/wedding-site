import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsClient } from 'aws4fetch';

/**
 * Where photo bytes live (ADR-0013): a private S3-compatible bucket (R2) on staging/production,
 * a directory elsewhere. Keys are server-generated (`<uuid>/<size>.webp`), never user input.
 * Nothing here is public: bytes are only ever sent through the API after a session check.
 */
export interface PhotoStorage {
  readonly kind: 's3' | 'fs';
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** The object's bytes, or null if it doesn't exist. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

const KEY_RE = /^[0-9a-f-]{36}\/(full|thumb)\.webp$/;
function checkKey(key: string) {
  if (!KEY_RE.test(key)) throw new Error('bad photo key');
}

export function fsStorage(dir: string): PhotoStorage {
  const file = (key: string) => {
    checkKey(key);
    return path.join(dir, key);
  };
  return {
    kind: 'fs',
    async put(key, body) {
      const f = file(key);
      await mkdir(path.dirname(f), { recursive: true });
      await writeFile(f, body, { mode: 0o600 });
    },
    async get(key) {
      try {
        return await readFile(file(key));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    async delete(key) {
      await rm(file(key), { force: true });
      await rm(path.dirname(file(key)), { recursive: false, force: true }).catch(() => {});
    },
  };
}

export interface S3Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function s3Storage(cfg: S3Config): PhotoStorage {
  const aws = new AwsClient({
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const url = (key: string) => {
    checkKey(key);
    return `${cfg.endpoint.replace(/\/$/, '')}/${cfg.bucket}/${key}`;
  };
  const call = async (key: string, init: RequestInit) => {
    const res = await aws.fetch(url(key), { ...init, signal: AbortSignal.timeout(20_000) });
    return res;
  };
  return {
    kind: 's3',
    async put(key, body, contentType) {
      const res = await call(key, {
        method: 'PUT',
        body: new Uint8Array(body),
        headers: { 'content-type': contentType },
      });
      if (!res.ok) throw new Error(`photo storage put failed (${res.status})`);
    },
    async get(key) {
      const res = await call(key, { method: 'GET' });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`photo storage get failed (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const res = await call(key, { method: 'DELETE' });
      if (!res.ok && res.status !== 404)
        throw new Error(`photo storage delete failed (${res.status})`);
    },
  };
}

export const photoKey = (id: string, size: 'full' | 'thumb') => `${id}/${size}.webp`;
