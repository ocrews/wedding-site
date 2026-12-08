'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { type AvatarLook, COUPLE_SLOTS } from '@wedding/schema/avatar';
import { FUN_HINT_MAX } from '@wedding/schema/game';
import { CharacterCreator, Preview } from '../_game/character-creator';
import { MessagesAdmin } from './messages-admin';
import { ScoresAdmin, TriviaAdmin } from './trivia-admin';

// Admin → Game: the couple's characters (name, look, wedding outfit, welcome message), wedding
// mode, and "play as" links. Saved via /api/admin/game.

interface Couple {
  slot: number;
  name: string;
  look: AvatarLook;
  weddingOutfit: 'suit' | 'dress';
  message: string;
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

const card = 'rounded-2xl border border-line bg-surface p-4';
const input = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm';

export function GameAdmin() {
  const [data, setData] = useState<{
    couple: Couple[];
    weddingMode: boolean;
    funHint: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api<{ couple: Couple[]; weddingMode: boolean; funHint: string }>('/game').then(
      (d) => alive && setData(d),
      (e: unknown) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  if (!data) return <p className="text-muted">{error ?? 'Loading…'}</p>;

  return (
    <div className="flex w-full flex-col gap-6 text-left">
      {error && (
        <p role="alert" className="rounded-lg border border-rave p-3 text-sm">
          {error}
        </p>
      )}
      <section className={`${card} flex items-center justify-between gap-3`}>
        <div>
          <div className="font-display text-xl">Wedding mode</div>
          <p className="text-sm text-muted">
            {data.weddingMode
              ? 'On: you’re under the arch in wedding outfits.'
              : 'Off: you’re greeting guests at the tent.'}
          </p>
        </div>
        <button
          className={`rounded-full px-5 py-2 text-sm ${data.weddingMode ? 'bg-accent text-surface' : 'border border-accent'}`}
          onClick={async () => {
            try {
              await api('/game/settings', 'PUT', { weddingMode: !data.weddingMode });
              reload();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          {data.weddingMode ? 'Turn off' : 'Turn on'}
        </button>
      </section>
      <FunHint
        key={data.funHint}
        value={data.funHint}
        onSave={async (funHint) => {
          try {
            await api('/game/settings', 'PUT', { funHint });
            reload();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
      <MessagesAdmin />
      <TriviaAdmin />
      <ScoresAdmin />
      {COUPLE_SLOTS.map((slot) => (
        <CoupleCard
          key={slot}
          slot={slot}
          current={data.couple.find((c) => c.slot === slot) ?? null}
          onSaved={reload}
          onError={setError}
        />
      ))}
    </div>
  );
}

function CoupleCard({
  slot,
  current,
  onSaved,
  onError,
}: {
  slot: number;
  current: Couple | null;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const [editing, setEditing] = useState(!current);
  const [name, setName] = useState(current?.name ?? '');
  const [message, setMessage] = useState(current?.message ?? '');
  const [weddingOutfit, setWeddingOutfit] = useState<'suit' | 'dress'>(
    current?.weddingOutfit ?? (slot === 1 ? 'suit' : 'dress'),
  );
  const [busy, setBusy] = useState(false);

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {current && <Preview look={current.look} scale={3} dirs={['down']} />}
          <div>
            <div className="text-xs uppercase tracking-widest text-muted">Character {slot}</div>
            <div className="font-display text-2xl">{current?.name ?? 'Not made yet'}</div>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          {current && (
            <Link
              href={`/play?as=${slot}`}
              className="rounded-full bg-accent px-4 py-1.5 text-center text-sm text-surface"
            >
              Play as {current.name}
            </Link>
          )}
          {current && !editing && (
            <button
              className="rounded-full border border-accent px-4 py-1.5 text-sm"
              onClick={() => setEditing(true)}
            >
              Edit
            </button>
          )}
        </div>
      </div>
      {current && !editing && current.message && (
        <p className="mt-2 text-sm text-muted">“{current.message}”</p>
      )}
      {editing && (
        <div className="mt-4">
          <CharacterCreator
            initial={current?.look}
            busy={busy}
            saveLabel="Save"
            onSave={async (look) => {
              if (!name.trim()) {
                onError('Give the character a name.');
                return;
              }
              setBusy(true);
              try {
                await api(`/game/couple/${slot}`, 'PUT', { name, look, weddingOutfit, message });
                setEditing(false);
                onSaved();
              } catch (e) {
                onError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="flex flex-col gap-1 text-xs uppercase tracking-widest text-muted">
              Name
              <input
                className={input}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-widest text-muted">Wedding outfit</span>
              <div className="flex gap-2">
                {(['suit', 'dress'] as const).map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setWeddingOutfit(o)}
                    className={`rounded-full border px-3 py-1 text-sm ${weddingOutfit === o ? 'border-accent bg-accent text-surface' : 'border-line text-muted'}`}
                  >
                    {o === 'suit' ? 'Suit' : 'Dress'}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1 text-xs uppercase tracking-widest text-muted">
              What you say when guests talk to you
              <textarea
                className={`${input} h-20 normal-case tracking-normal`}
                maxLength={280}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
          </CharacterCreator>
          {current && (
            <button className="mt-2 text-sm text-muted underline" onClick={() => setEditing(false)}>
              Cancel
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The hint guests get when they arrive by "RSVP (the fun way)" (they start at the street). */
function FunHint({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [text, setText] = useState(value);
  return (
    <section className={`${card} flex flex-col gap-2`}>
      <div className="font-display text-xl">Fun-way hint</div>
      <p className="text-sm text-muted">
        Shown when a guest taps “RSVP (the fun way)”. They start at the street and have to find the
        DJ in the tent. After they RSVP, the game always starts in the tent.
      </p>
      <div className="flex gap-2">
        <input
          aria-label="Fun-way hint"
          maxLength={FUN_HINT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-1 rounded border border-line bg-surface px-2 py-1.5 text-sm"
        />
        <button
          className="rounded-full bg-accent px-4 py-1.5 text-sm text-surface disabled:opacity-30"
          disabled={!text.trim() || text === value}
          onClick={() => void onSave(text.trim())}
        >
          Save
        </button>
      </div>
    </section>
  );
}
