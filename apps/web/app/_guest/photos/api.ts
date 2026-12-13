/** Photo wall client helpers (ADR-0013). Images are served only through the gated API. */
export interface Photo {
  id: string;
  credit: string;
  caption: string | null;
  width: number;
  height: number;
  mine: boolean;
  /** Only present on the household's own photos. */
  status?: 'pending' | 'approved' | 'hidden';
}
export interface PhotoPage {
  photos: Photo[];
  next: number | null;
  waiting: number;
}

export const MAX_BYTES = 15 * 1024 * 1024;
export const src = (p: Pick<Photo, 'id'>, size: 'thumb' | 'full', base = '/api/guest/photos') =>
  `${base}/${p.id}/${size}`;

/** A small, stable tilt per photo (polaroids pinned slightly askew). */
export function tilt(id: string, max = 3) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 1000) / 1000 - 0.5) * 2 * max;
}

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(body.message ?? 'Something went wrong. Try again.');
  return body;
}

export const loadPage = (offset = 0) =>
  fetch(`/api/guest/photos?offset=${offset}`, { cache: 'no-store' }).then((r) =>
    json<PhotoPage>(r),
  );
export const loadLine = () =>
  fetch('/api/guest/photos/line', { cache: 'no-store' }).then((r) => json<{ photos: Photo[] }>(r));

export async function uploadOne(
  file: File,
  caption: string,
  url = '/api/guest/photos',
  extra = '',
) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is over 15 MB.`);
  const q = new URLSearchParams();
  if (caption.trim()) q.set('caption', caption.trim().slice(0, 140));
  const res = await fetch(`${url}?${q.toString()}${extra}`, {
    method: 'POST',
    headers: { 'content-type': file.type || 'image/jpeg' },
    body: file,
  });
  return json<{ id: string; status: string }>(res);
}

export async function deleteMine(id: string) {
  const res = await fetch(`/api/guest/photos/${id}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error('That didn’t delete. Try again.');
}

/**
 * The couple's own uploads are credited "The couple" by default; guests see their names instead,
 * taken from the site title ("A & B" → "A and B") so names never live in the repo.
 */
let coupleName: string | null = null;
export function setCoupleName(title: string) {
  coupleName = title.includes('&') ? title.replace(/\s*&\s*/, ' and ') : null;
}
export function creditOf(p: { credit: string }) {
  return coupleName && /^the couple$/i.test(p.credit.trim()) ? coupleName : p.credit;
}
