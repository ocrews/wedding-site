'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useState } from 'react';
import type { ExtraGuest, Household, InvitedGuest, Song } from './types';

const MAX_SONGS = 6;

const field =
  'w-full rounded-[3px] border border-line bg-bg px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:border-accent focus:outline-none';
const pill = (on: boolean) =>
  `flex-1 rounded-full border-2 px-4 py-2 text-sm transition ${
    on ? 'border-accent bg-accent text-surface' : 'border-line text-muted hover:border-accent'
  }`;
const ghost = 'text-sm text-muted underline underline-offset-4 hover:text-text';
const card = 'rounded-card border border-line bg-surface p-4 text-left sm:p-5';

function newKey() {
  return crypto.randomUUID();
}

export function RsvpForm({ initial }: { initial: Household }) {
  const router = useRouter();
  const [h, setH] = useState(initial);
  const [editing, setEditing] = useState(!initial.responded);
  const [invited, setInvited] = useState<InvitedGuest[]>(initial.invited);
  const [extras, setExtras] = useState<ExtraGuest[]>(initial.extras);
  const [songs, setSongs] = useState<Song[]>(initial.songs);
  // One key per attempt: a retry after a network blip replays safely; a new edit gets a new key.
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = (next: Household) => {
    setH(next);
    setInvited(next.invited);
    setExtras(next.extras);
    setSongs(next.songs);
    setKey(newKey());
  };

  const unanswered = invited.some((g) => g.attending === null);
  const setGuest = (i: number, patch: Partial<InvitedGuest>) => {
    setInvited((gs) => gs.map((g, j) => (j === i ? { ...g, ...patch } : g)));
    setKey(newKey());
  };
  const setExtra = (i: number, patch: Partial<ExtraGuest>) => {
    setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    setKey(newKey());
  };
  const setSong = (i: number, patch: Partial<Song>) => {
    setSongs((ss) => ss.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setKey(newKey());
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (unanswered) {
      setError('Kindly answer yes or no for each guest.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/guest/rsvp', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: key,
          version: h.version,
          invited: invited.map(({ id, attending, email, dietary }) => ({
            id,
            attending,
            email,
            dietary,
          })),
          extras: extras
            .filter((x) => x.firstName.trim())
            .map(({ id, firstName, ageGroup, dietary }) => ({ id, firstName, ageGroup, dietary })),
          songs: songs
            .filter((s) => s.title.trim() && s.artist.trim())
            .map((s) => ({ ...s, singer: s.kind === 'karaoke' ? (s.singer ?? 'me') : null })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as Household & {
        message?: string;
        issues?: { path: string; message: string }[];
      };
      if (res.ok) {
        reset(body);
        setEditing(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (res.status === 401) {
        router.refresh();
        return;
      }
      if (res.status === 409) {
        const latest = await fetch('/api/guest/me', { cache: 'no-store' });
        if (latest.ok) reset((await latest.json()) as Household);
      }
      setError(
        body.message ??
          body.issues?.[0]?.message ??
          'Your reply didn’t go through. Please try again.',
      );
    } catch {
      setError(
        'Can’t reach the site right now. Your answers are still here; try again in a minute.',
      );
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await fetch('/api/guest/logout', { method: 'POST' }).catch(() => {});
    router.refresh();
  };

  if (!editing) {
    const coming = h.invited.filter((g) => g.attending).length + h.extras.length;
    return (
      <section className="flex w-full flex-col gap-4">
        <div className={card}>
          <h2 className="font-display text-2xl">
            {coming > 0 ? 'We’ll see you under the canvas!' : 'You’ll be dearly missed!'}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Your reply is on file. You may amend it at any time.
          </p>
          <ul className="mt-4 flex flex-col gap-1 text-sm">
            {h.invited.map((g) => (
              <li key={g.id}>
                {g.attending ? '✓' : '✗'} {g.firstName}
              </li>
            ))}
            {h.extras.map((x) => (
              <li key={x.id}>
                ✓ {x.firstName}{' '}
                <span className="text-muted">({x.ageGroup === 'child' ? 'kid' : 'guest'})</span>
              </li>
            ))}
          </ul>
          {h.songs.length > 0 && (
            <p className="mt-3 text-sm text-muted">
              {h.songs.length} song request{h.songs.length === 1 ? '' : 's'} sent to the DJ booth.
            </p>
          )}
        </div>
        <div className="flex items-center justify-center gap-6">
          <button
            className="rounded-full border-2 border-accent px-6 py-2"
            onClick={() => setEditing(true)}
          >
            Amend your reply
          </button>
          <button className={ghost} onClick={signOut}>
            Not you? Sign out
          </button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-5" noValidate>
      <Section title="Who will attend?">
        {invited.map((g, i) => (
          <div
            key={g.id}
            className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-display text-lg">{g.firstName}</span>
            </div>
            <div
              className="flex gap-2"
              role="radiogroup"
              aria-label={`Will ${g.firstName} attend?`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={g.attending === true}
                className={pill(g.attending === true)}
                onClick={() => setGuest(i, { attending: true })}
              >
                Joyfully accepts
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={g.attending === false}
                className={pill(g.attending === false)}
                onClick={() => setGuest(i, { attending: false })}
              >
                Regretfully declines
              </button>
            </div>
            {g.attending && (
              <>
                <input
                  className={field}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="Email for dispatches (optional)"
                  value={g.email ?? ''}
                  onChange={(e) => setGuest(i, { email: e.target.value })}
                />
                <input
                  className={field}
                  placeholder="Dietary needs (optional)"
                  maxLength={500}
                  value={g.dietary ?? ''}
                  onChange={(e) => setGuest(i, { dietary: e.target.value })}
                />
              </>
            )}
          </div>
        ))}
      </Section>

      {h.maxExtraGuests > 0 && (
        <Section
          title="Bringing a companion?"
          hint={`You can add up to ${h.maxExtraGuests} more ${h.maxExtraGuests === 1 ? 'person' : 'people'}.`}
        >
          {extras.map((x, i) => (
            <div
              key={x.id ?? `new-${i}`}
              className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0"
            >
              <div className="flex gap-2">
                <input
                  className={field}
                  placeholder="Their name"
                  maxLength={80}
                  value={x.firstName}
                  onChange={(e) => setExtra(i, { firstName: e.target.value })}
                />
                <button
                  type="button"
                  aria-label={`Remove ${x.firstName || 'guest'}`}
                  className="px-2 text-muted hover:text-text"
                  onClick={() => {
                    setExtras((xs) => xs.filter((_, j) => j !== i));
                    setKey(newKey());
                  }}
                >
                  ✕
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={pill(x.ageGroup === 'adult')}
                  onClick={() => setExtra(i, { ageGroup: 'adult' })}
                >
                  Adult
                </button>
                <button
                  type="button"
                  className={pill(x.ageGroup === 'child')}
                  onClick={() => setExtra(i, { ageGroup: 'child' })}
                >
                  Kid
                </button>
              </div>
              <input
                className={field}
                placeholder="Dietary needs (optional)"
                maxLength={500}
                value={x.dietary ?? ''}
                onChange={(e) => setExtra(i, { dietary: e.target.value })}
              />
            </div>
          ))}
          {extras.length < h.maxExtraGuests && (
            <button
              type="button"
              className="self-start rounded-full border border-dashed border-accent px-4 py-2 text-sm"
              onClick={() => {
                setExtras((xs) => [...xs, { firstName: '', ageGroup: 'adult', dietary: null }]);
                setKey(newKey());
              }}
            >
              + Add a companion
            </button>
          )}
        </Section>
      )}

      <Section
        title="Request a tune"
        hint="Something for the DJ to spin, or a number you’d like to sing at karaoke."
      >
        {songs.map((s, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0"
          >
            <div className="flex gap-2">
              <button
                type="button"
                className={pill(s.kind === 'dj')}
                onClick={() => setSong(i, { kind: 'dj' })}
              >
                DJ, spin this
              </button>
              <button
                type="button"
                className={pill(s.kind === 'karaoke')}
                onClick={() => setSong(i, { kind: 'karaoke', singer: s.singer ?? 'me' })}
              >
                I’ll sing it
              </button>
            </div>
            <div className="flex gap-2">
              <input
                className={field}
                placeholder="Song"
                maxLength={200}
                value={s.title}
                onChange={(e) => setSong(i, { title: e.target.value })}
              />
              <input
                className={field}
                placeholder="Artist"
                maxLength={200}
                value={s.artist}
                onChange={(e) => setSong(i, { artist: e.target.value })}
              />
              <button
                type="button"
                aria-label="Remove song"
                className="px-2 text-muted hover:text-text"
                onClick={() => {
                  setSongs((ss) => ss.filter((_, j) => j !== i));
                  setKey(newKey());
                }}
              >
                ✕
              </button>
            </div>
            {s.kind === 'karaoke' && (
              <label className="flex items-center gap-2 text-sm text-muted">
                Who’s singing?
                <select
                  className="rounded-lg border border-line bg-bg px-2 py-1 text-text"
                  value={s.singer ?? 'me'}
                  onChange={(e) => setSong(i, { singer: e.target.value as Song['singer'] })}
                >
                  <option value="me">Me</option>
                  <option value="us">Our group</option>
                  <option value="couple">I want the newlyweds to sing it</option>
                </select>
              </label>
            )}
          </div>
        ))}
        {songs.length < MAX_SONGS && (
          <button
            type="button"
            className="self-start rounded-full border border-dashed border-accent px-4 py-2 text-sm"
            onClick={() => {
              setSongs((ss) => [...ss, { kind: 'dj', title: '', artist: '', singer: null }]);
              setKey(newKey());
            }}
          >
            + Add a tune
          </button>
        )}
      </Section>

      <p role="alert" aria-live="polite" className="min-h-5 text-center text-sm text-rave">
        {error}
      </p>
      <div className="flex flex-col items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="w-full max-w-xs rounded-full border-2 border-accent bg-accent px-8 py-3 font-display text-lg text-surface transition hover:brightness-110 disabled:opacity-50"
        >
          {busy ? 'Saving…' : h.responded ? 'Save amendments' : 'Post your reply'}
        </button>
        {h.responded && (
          <button
            type="button"
            className={ghost}
            onClick={() => {
              reset(h);
              setEditing(false);
            }}
          >
            Cancel
          </button>
        )}
        <button type="button" className={ghost} onClick={signOut}>
          Not you? Sign out
        </button>
      </div>
    </form>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className={`${card} flex flex-col gap-3`}>
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="font-display text-xl">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </fieldset>
  );
}
