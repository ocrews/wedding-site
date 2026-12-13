'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { THEMES } from '@wedding/schema/content';
import { DEFAULT_CLIPS } from '../_guest/society';

// Admin → Site & songs: theme preset, countdown date and hero lines; then the song request queue
// (approve to share with every household, hide to keep it off the list).

interface Settings {
  theme: string;
  weddingAt?: string;
  tagline?: string;
  subline?: string;
  headline?: string;
  deck?: string;
  aside?: string;
  clippings?: Clip[];
}
interface Clip {
  head: string;
  body: string;
  picture: 'none' | 'chicken';
}
interface AdminSong {
  key: string;
  title: string;
  artist: string;
  requests: number;
  votes: number;
  status: 'pending' | 'approved' | 'hidden';
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const out = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) throw new Error(out.message ?? out.error ?? `HTTP ${res.status}`);
  return out;
}

const card = 'rounded-2xl border border-line bg-surface p-4 text-left';
const input = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm';
const quiet =
  'rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-text disabled:opacity-30';
const btn =
  'rounded-full border border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-surface disabled:opacity-40';

/** "2030-06-01T16:00:00-05:00" ↔ the three form fields (date, time, UTC offset). */
function split(at?: string) {
  const m = at?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?([+-]\d{2}:\d{2}|Z)$/);
  return m
    ? { date: m[1]!, time: m[2]!, offset: m[3] === 'Z' ? '+00:00' : m[3]! }
    : { date: '', time: '16:00', offset: '-05:00' };
}

export function SiteAdmin() {
  return (
    <div className="flex w-full flex-col gap-6 text-left">
      <SettingsCard />
      <SongsCard />
    </div>
  );
}

function SettingsCard() {
  const [data, setData] = useState<{ settings: Settings; version: number } | null>(null);
  const [when, setWhen] = useState(split());
  const [msg, setMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    api<{ settings: Settings; version: number }>('/site').then(
      (d) => {
        if (!alive) return;
        setData(d);
        setWhen(split(d.settings.weddingAt));
      },
      (e: unknown) => alive && setMsg((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  if (!data) return <p className="text-muted">{msg ?? 'Loading…'}</p>;
  const s = data.settings;
  const set = (patch: Partial<Settings>) => setData({ ...data, settings: { ...s, ...patch } });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const weddingAt = when.date ? `${when.date}T${when.time}:00${when.offset}` : '';
      const out = await api<{ version: number }>('/site', 'PUT', {
        version: data.version,
        settings: {
          ...s,
          weddingAt,
          tagline: s.tagline ?? '',
          subline: s.subline ?? '',
          headline: s.headline ?? '',
          deck: s.deck ?? '',
          aside: s.aside ?? '',
          ...(s.clippings
            ? { clippings: s.clippings.filter((c) => c.head.trim() && c.body.trim()) }
            : {}),
        },
      });
      setMsg('Saved. Guests see it on their next page load.');
      setData({ ...data, version: out.version });
    } catch (err) {
      setMsg((err as Error).message);
      if ((err as Error).message.includes('reload')) setTick((t) => t + 1);
    }
  };

  return (
    <form onSubmit={save} className={`${card} flex flex-col gap-4`}>
      <h2 className="font-display text-2xl">Site</h2>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-bold">Look</legend>
        {THEMES.map((t) => (
          <label key={t.key} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="theme"
              value={t.key}
              checked={s.theme === t.key}
              onChange={() => set({ theme: t.key })}
            />
            {t.label}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          Ceremony date
          <input
            type="date"
            className={input}
            value={when.date}
            onChange={(e) => setWhen({ ...when, date: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Start time
          <input
            type="time"
            className={input}
            value={when.time}
            onChange={(e) => setWhen({ ...when, time: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          UTC offset
          <input
            className={input}
            value={when.offset}
            pattern="[+-]\d{2}:\d{2}"
            onChange={(e) => setWhen({ ...when, offset: e.target.value })}
          />
          <span className="text-xs text-muted">Central daylight time is −05:00</span>
        </label>
      </div>
      <p className="-mt-2 text-xs text-muted">
        Drives the countdown. Leave the date empty to hide it.
      </p>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-bold">Front-page headline</legend>
        <p className="-mt-1 text-xs text-muted">
          Leave a line empty to use the default shown in grey.
        </p>
        {(
          [
            ['tagline', 'Kicker (small line on top)', 'Extra! Extra!', 120],
            ['headline', 'Headline', 'A Union Most Joyous', 120],
            ['deck', 'Line under the headline', '<site title> to wed beneath the open sky', 160],
            ['subline', 'Date line', '<ceremony date> · Celebration to follow', 120],
            ['aside', 'Italic line', 'Dancing until the lamps go out, and somewhat after', 160],
          ] as const
        ).map(([key, label, placeholder, max]) => (
          <label key={key} className="flex flex-col gap-1 text-sm">
            {label}
            <input
              className={input}
              maxLength={max}
              value={s[key] ?? ''}
              placeholder={placeholder}
              onChange={(e) => set({ [key]: e.target.value })}
            />
          </label>
        ))}
      </fieldset>
      <ClippingsEditor
        clips={s.clippings ?? DEFAULT_CLIPS}
        onChange={(clippings) => set({ clippings })}
      />
      <div className="flex items-center gap-3">
        <button className={btn} type="submit">
          Save
        </button>
        {msg && (
          <span role="status" className="text-sm text-muted">
            {msg}
          </span>
        )}
      </div>
    </form>
  );
}

/** The back page's pasted-on clippings: add, edit, reorder, remove (up to eight). */
function ClippingsEditor({ clips, onChange }: { clips: Clip[]; onChange: (c: Clip[]) => void }) {
  const put = (i: number, patch: Partial<Clip>) =>
    onChange(clips.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: number) => {
    const next = [...clips];
    const [c] = next.splice(i, 1);
    next.splice(i + d, 0, c!);
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-bold">Clippings (end of the page)</legend>
      {clips.map((c, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${input} flex-1`}
              maxLength={40}
              value={c.head}
              placeholder="Heading (e.g. Notice)"
              aria-label={`Clipping ${i + 1} heading`}
              onChange={(e) => put(i, { head: e.target.value })}
            />
            <select
              className={`${input} w-auto`}
              value={c.picture}
              aria-label={`Clipping ${i + 1} drawing`}
              onChange={(e) => put(i, { picture: e.target.value as Clip['picture'] })}
            >
              <option value="none">No drawing</option>
              <option value="chicken">Chicken</option>
            </select>
            <button type="button" className={quiet} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button
              type="button"
              className={quiet}
              disabled={i === clips.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={quiet}
              onClick={() => onChange(clips.filter((_, n) => n !== i))}
            >
              Remove
            </button>
          </div>
          <textarea
            className={input}
            rows={3}
            maxLength={400}
            value={c.body}
            aria-label={`Clipping ${i + 1} text`}
            onChange={(e) => put(i, { body: e.target.value })}
          />
        </div>
      ))}
      {clips.length < 8 && (
        <button
          type="button"
          className={`${quiet} self-start`}
          onClick={() => onChange([...clips, { head: '', body: '', picture: 'none' }])}
        >
          + Add a clipping
        </button>
      )}
    </fieldset>
  );
}

function SongsCard() {
  const [songs, setSongs] = useState<AdminSong[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api<{ songs: AdminSong[] }>('/songs').then(
      (d) => alive && setSongs(d.songs),
      (e: unknown) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const decide = async (key: string, status: 'approved' | 'hidden') => {
    try {
      await api('/songs/status', 'POST', { key, status });
      window.dispatchEvent(new Event('admin:counts'));
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className={card}>
      <h2 className="font-display text-2xl">Song requests</h2>
      <p className="mt-1 text-sm text-muted">
        DJ requests from RSVPs. Approved songs appear on the shared list (when the Songs module is
        shown) where every household can upvote them. Approving or hiding applies to everyone who
        asked for that song.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-rave">
          {error}
        </p>
      )}
      {!songs ? (
        <p className="mt-3 text-muted">Loading…</p>
      ) : songs.length === 0 ? (
        <p className="mt-3 text-muted">No requests yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {songs.map((s) => (
            <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-sm">
                <span className="font-bold">{s.title}</span>
                <span className="text-muted"> · {s.artist}</span>
                <span className="ml-2 text-xs text-muted">
                  {s.requests} asked · {s.votes} votes
                </span>
              </span>
              <span className="flex items-center gap-1">
                <span
                  className={`mr-1 text-xs ${s.status === 'pending' ? 'text-accent' : s.status === 'approved' ? 'text-moss' : 'text-muted'}`}
                >
                  {s.status}
                </span>
                <button
                  className={quiet}
                  disabled={s.status === 'approved'}
                  onClick={() => void decide(s.key, 'approved')}
                >
                  Approve
                </button>
                <button
                  className={quiet}
                  disabled={s.status === 'hidden'}
                  onClick={() => void decide(s.key, 'hidden')}
                >
                  Hide
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
