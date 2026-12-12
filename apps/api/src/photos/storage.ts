import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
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
  /** Size in bytes, or null if it doesn't exist. */
  size(key: string): Promise<number | null>;
  /** Bytes `start..end` (inclusive), for video seeking (HTTP Range). */
  getRange(key: string, start: number, end: number): Promise<Buffer>;
  /**
   * A short-lived, signed link the browser can fetch directly (S3/R2 only). Lets big videos skip
   * the api: the api checks the household first, then hands this out (ADR-0019).
   */
  signedUrl?(key: string, seconds: number): Promise<string>;
  delete(key: string): Promise<void>;
  /** Multipart upload for big videos: parts arrive in order, all but the last equal-sized. */
  startMultipart(key: string): Promise<string>;
  putPart(key: string, uploadId: string, partNumber: number, body: Buffer): Promise<string>;
  completeMultipart(key: string, uploadId: string, etags: string[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
}

const UPLOAD_ID_RE = /^[A-Za-z0-9._~+/=-]{1,1024}$/;

const KEY_RE = /^[0-9a-f-]{36}\/(full\.webp|thumb\.webp|clip\.mp4)$/;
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
    async size(key) {
      try {
        return (await stat(file(key))).size;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    async getRange(key, start, end) {
      const fh = await open(file(key), 'r');
      try {
        const buf = Buffer.alloc(end - start + 1);
        const { bytesRead } = await fh.read(buf, 0, buf.length, start);
        return buf.subarray(0, bytesRead);
      } finally {
        await fh.close();
      }
    },
    async delete(key) {
      await rm(file(key), { force: true });
      await rm(path.dirname(file(key)), { recursive: false, force: true }).catch(() => {});
    },
    async startMultipart(key) {
      const f = file(key);
      await mkdir(path.dirname(f), { recursive: true });
      const id = randomUUID();
      await writeFile(`${f}.${id}.part`, Buffer.alloc(0), { mode: 0o600 });
      return id;
    },
    async putPart(key, uploadId, partNumber, body) {
      if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new Error('bad upload id');
      await appendFile(`${file(key)}.${uploadId}.part`, body);
      return String(partNumber);
    },
    async completeMultipart(key, uploadId) {
      if (!/^[0-9a-f-]{36}$/.test(uploadId)) throw new Error('bad upload id');
      await rename(`${file(key)}.${uploadId}.part`, file(key));
    },
    async abortMultipart(key, uploadId) {
      if (!/^[0-9a-f-]{36}$/.test(uploadId)) return;
      await rm(`${file(key)}.${uploadId}.part`, { force: true });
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
    async size(key) {
      const res = await call(key, { method: 'HEAD' });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`photo storage head failed (${res.status})`);
      return Number(res.headers.get('content-length') ?? 0);
    },
    async signedUrl(key, seconds) {
      const signed = await aws.sign(`${url(key)}?X-Amz-Expires=${seconds}`, {
        method: 'GET',
        aws: { signQuery: true },
      });
      return signed.url;
    },
    async getRange(key, start, end) {
      const res = await call(key, { method: 'GET', headers: { range: `bytes=${start}-${end}` } });
      if (!res.ok) throw new Error(`photo storage range failed (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const res = await call(key, { method: 'DELETE' });
      if (!res.ok && res.status !== 404)
        throw new Error(`photo storage delete failed (${res.status})`);
    },
    // S3 multipart (R2 supports it): create → upload parts → complete (or abort).
    async startMultipart(key) {
      const res = await aws.fetch(`${url(key)}?uploads`, {
        method: 'POST',
        headers: { 'content-type': 'video/mp4' },
        signal: AbortSignal.timeout(20_000),
      });
      const xml = await res.text();
      const id = xml.match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
      if (!res.ok || !id || !UPLOAD_ID_RE.test(id))
        throw new Error(`photo storage multipart start failed (${res.status})`);
      return id;
    },
    async putPart(key, uploadId, partNumber, body) {
      const q = new URLSearchParams({ partNumber: String(partNumber), uploadId });
      const res = await aws.fetch(`${url(key)}?${q.toString()}`, {
        method: 'PUT',
        // A view, not a copy: pieces are 48 MB.
        body: new Uint8Array(body.buffer, body.byteOffset, body.length),
        signal: AbortSignal.timeout(120_000),
      });
      const etag = res.headers.get('etag');
      if (!res.ok || !etag) throw new Error(`photo storage part failed (${res.status})`);
      return etag;
    },
    async completeMultipart(key, uploadId, etags) {
      const parts = etags
        .map(
          (e, i) =>
            `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e.replace(/[<>&]/g, '')}</ETag></Part>`,
        )
        .join('');
      const res = await aws.fetch(`${url(key)}?uploadId=${encodeURIComponent(uploadId)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/xml' },
        body: `<CompleteMultipartUpload>${parts}</CompleteMultipartUpload>`,
        signal: AbortSignal.timeout(60_000),
      });
      const text = await res.text();
      if (!res.ok || text.includes('<Error>'))
        throw new Error(`photo storage multipart complete failed (${res.status})`);
    },
    async abortMultipart(key, uploadId) {
      await aws
        .fetch(`${url(key)}?uploadId=${encodeURIComponent(uploadId)}`, {
          method: 'DELETE',
          signal: AbortSignal.timeout(20_000),
        })
        .catch(() => {});
    },
  };
}

export const photoKey = (id: string, size: 'full' | 'thumb') => `${id}/${size}.webp`;
export const clipKey = (id: string) => `${id}/clip.mp4`;
