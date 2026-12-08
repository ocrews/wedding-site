'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useCallback, useEffect, useState } from 'react';
import { UploadSheet } from '../_guest/photos/upload-sheet';

// Admin → Photos: upload the couple's photos (approved at once) and moderate guests' uploads.
// Approve shows a photo to every signed-in household; Hide takes it down; Delete removes the file.

interface AdminPhoto {
  id: string;
  credit: string;
  caption: string | null;
  status: 'pending' | 'approved' | 'hidden';
  household: string | null;
  createdAt: string;
}

const quiet =
  'rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-text disabled:opacity-30';
const CREDIT_KEY = 'wd-photo-credit';

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const out = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) throw new Error(out.message ?? out.error ?? `HTTP ${res.status}`);
  return out;
}

export function PhotosAdmin() {
  const [photos, setPhotos] = useState<AdminPhoto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [credit, setCredit] = useState(() => {
    try {
      return localStorage.getItem(CREDIT_KEY) ?? 'The couple';
    } catch {
      return 'The couple';
    }
  });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => {
    setTick((t) => t + 1);
    window.dispatchEvent(new Event('admin:counts'));
  }, []);

  useEffect(() => {
    let alive = true;
    api<{ photos: AdminPhoto[] }>('/photos').then(
      (d) => alive && setPhotos(d.photos),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      setError(null);
      await fn();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pending = photos?.filter((p) => p.status === 'pending').length ?? 0;

  return (
    <div className="flex w-full flex-col gap-5 text-left">
      <p className="text-sm text-muted">
        Shown on the guest page’s Photo wall (turn it on in Page) and on the corkboard in the game.
        Guests’ uploads wait here until you approve them. Location data is removed from every photo.
      </p>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4">
        <label className="flex flex-col gap-1 text-sm">
          Credit on our photos
          <input
            value={credit}
            maxLength={80}
            onChange={(e) => {
              setCredit(e.target.value);
              try {
                localStorage.setItem(CREDIT_KEY, e.target.value);
              } catch {
                /* private mode: fine */
              }
            }}
            className="rounded-lg border border-line bg-bg px-3 py-2"
          />
        </label>
        <button
          type="button"
          disabled={!credit.trim()}
          onClick={() => setAdding(true)}
          className="rounded-full border-2 border-accent bg-accent px-5 py-2 font-bold text-surface disabled:opacity-50"
        >
          + Add our photos
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-rave p-3 text-sm">
          {error}
        </p>
      )}
      {!photos ? (
        <p className="text-muted">Loading…</p>
      ) : photos.length === 0 ? (
        <p className="text-muted">No photos yet.</p>
      ) : (
        <>
          {pending > 0 && <h3 className="font-display text-xl">{pending} waiting for you</h3>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p) => (
              <li
                key={p.id}
                className={`flex flex-col gap-2 rounded-2xl border bg-surface p-2 ${
                  p.status === 'pending' ? 'border-accent' : 'border-line'
                } ${p.status === 'hidden' ? 'opacity-60' : ''}`}
              >
                <a href={`/api/admin/photos/${p.id}/full`} target="_blank" rel="noreferrer">
                  <img
                    src={`/api/admin/photos/${p.id}/thumb`}
                    alt={p.caption ?? 'Photo'}
                    loading="lazy"
                    className="aspect-square w-full rounded-xl bg-bg object-cover"
                  />
                </a>
                <div className="text-xs">
                  <span
                    className={
                      p.status === 'pending'
                        ? 'text-accent'
                        : p.status === 'approved'
                          ? 'text-moss'
                          : 'text-muted'
                    }
                  >
                    {p.status}
                  </span>{' '}
                  · {p.household ?? 'You'} · “{p.credit}”
                </div>
                <input
                  defaultValue={p.caption ?? ''}
                  maxLength={140}
                  placeholder="Caption"
                  aria-label="Caption"
                  onBlur={(e) =>
                    e.target.value !== (p.caption ?? '') &&
                    void act(() => api(`/photos/${p.id}`, 'PATCH', { caption: e.target.value }))
                  }
                  className="rounded-lg border border-line bg-bg px-2 py-1 text-sm"
                />
                <div className="flex flex-wrap gap-1">
                  <button
                    className={quiet}
                    disabled={p.status === 'approved'}
                    onClick={() =>
                      void act(() => api(`/photos/${p.id}`, 'PATCH', { status: 'approved' }))
                    }
                  >
                    Approve
                  </button>
                  <button
                    className={quiet}
                    disabled={p.status === 'hidden'}
                    onClick={() =>
                      void act(() => api(`/photos/${p.id}`, 'PATCH', { status: 'hidden' }))
                    }
                  >
                    Hide
                  </button>
                  <button
                    className={quiet}
                    onClick={() =>
                      window.confirm('Delete this photo for good?') &&
                      void act(() => api(`/photos/${p.id}`, 'DELETE'))
                    }
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {adding && (
        <UploadSheet
          admin={{ credit: credit.trim() }}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
