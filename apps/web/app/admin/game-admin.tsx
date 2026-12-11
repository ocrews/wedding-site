'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GHOST_H, GHOST_W, ghostCharacter } from '@wedding/game/art';
import {
  type AvatarLook,
  COUPLE_SLOTS,
  GHOST_SAYINGS_MAX,
  type Ghost,
} from '@wedding/schema/avatar';
import { FUN_HINT_MAX, PET_SAYINGS_MAX, type Pets } from '@wedding/schema/game';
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
    ghosts: Ghost[];
    pets: Pets;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api<{
      couple: Couple[];
      weddingMode: boolean;
      funHint: string;
      ghosts: Ghost[];
      pets: Pets;
    }>('/game').then(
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
      <GhostsAdmin
        key={JSON.stringify(data.ghosts)}
        ghosts={data.ghosts}
        onSave={async (ghosts) => {
          try {
            setError(null);
            await api('/game/ghosts', 'PUT', { ghosts });
            reload();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
      <PetsAdmin
        key={JSON.stringify(data.pets)}
        pets={data.pets}
        onSave={async (pets) => {
          try {
            setError(null);
            await api('/game/pets', 'PUT', { pets });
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

/** A ghost as it appears in the game (front and side). */
function GhostPreview({ look, scale = 3 }: { look: AvatarLook; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, cv.width, cv.height);
    c.imageSmoothingEnabled = false;
    (['down', 'right'] as const).forEach((d, i) => {
      const tmp = document.createElement('canvas');
      tmp.width = GHOST_W;
      tmp.height = GHOST_H;
      ghostCharacter(tmp.getContext('2d', { willReadFrequently: true })!, look, d, 1);
      c.globalAlpha = 0.85;
      c.drawImage(tmp, i * (GHOST_W + 4) * scale, 0, GHOST_W * scale, GHOST_H * scale);
    });
  }, [look, scale]);
  return (
    <canvas
      ref={ref}
      width={2 * (GHOST_W + 4) * scale}
      height={GHOST_H * scale}
      className="rounded-lg bg-[#68ad4f] [image-rendering:pixelated]"
      role="img"
      aria-label="Ghost preview"
    />
  );
}

/**
 * The two ghosts drifting around the map: each one's look (the character creator; the game
 * shows them from the waist up, pale, with a tail and a halo), name, and sayings that rotate.
 */
function GhostsAdmin({
  ghosts,
  onSave,
}: {
  ghosts: Ghost[];
  onSave: (g: Ghost[]) => Promise<void>;
}) {
  const pad = (g: Ghost) => ({
    ...g,
    sayings: [...g.sayings, ...Array(GHOST_SAYINGS_MAX).fill('')].slice(0, GHOST_SAYINGS_MAX),
  });
  const [form, setForm] = useState(() => ghosts.map(pad));
  const [editing, setEditing] = useState<number | null>(null);
  const set = (i: number, patch: Partial<Ghost>) =>
    setForm((f) => f.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  const clean = form.map((g) => ({
    ...g,
    sayings: g.sayings.map((x) => x.trim()).filter(Boolean),
  }));
  const valid = clean.every((g) => g.name.trim() && g.sayings.length > 0);
  return (
    <section className={`${card} flex flex-col gap-3`}>
      <div className="font-display text-xl">Ghosts</div>
      <p className="text-sm text-muted">
        Two friendly spirits drift around the map. Talk to one and you hear his next saying (each
        device remembers where it left off). Changes go live when you press Save ghosts.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.map((g, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex items-end gap-3">
              <GhostPreview look={g.look} />
              <button
                className="rounded-full border border-accent px-3 py-1 text-xs"
                onClick={() => setEditing(editing === i ? null : i)}
              >
                {editing === i ? 'Close' : 'Change look'}
              </button>
            </div>
            <label className="flex flex-col gap-1 text-sm">
              Name
              <input
                maxLength={40}
                value={g.name}
                onChange={(e) => set(i, { name: e.target.value })}
                className="rounded border border-line bg-surface px-2 py-1.5 text-sm"
              />
            </label>
            <span className="text-sm">Sayings</span>
            {g.sayings.map((line, k) => (
              <input
                key={k}
                aria-label={`Saying ${k + 1}`}
                maxLength={200}
                value={line}
                placeholder={k === 0 ? 'Words of wisdom…' : 'Optional'}
                onChange={(e) =>
                  set(i, { sayings: g.sayings.map((x, m) => (m === k ? e.target.value : x)) })
                }
                className="rounded border border-line bg-surface px-2 py-1.5 text-sm"
              />
            ))}
          </div>
        ))}
      </div>
      {editing !== null && (
        <div className="rounded-xl border border-line p-3">
          <div className="mb-2 text-sm text-muted">
            {form[editing]!.name}: the game shows the waist up.
          </div>
          <CharacterCreator
            key={editing}
            initial={form[editing]!.look}
            saveLabel="Use this look"
            onSave={(look) => {
              set(editing, { look });
              setEditing(null);
            }}
          />
        </div>
      )}
      <button
        className="self-start rounded-full bg-accent px-4 py-1.5 text-sm text-surface disabled:opacity-30"
        disabled={!valid}
        onClick={() => void onSave(clean)}
      >
        Save ghosts
      </button>
    </section>
  );
}

/** The pets near the barns: each one's name and what they "say" when you talk to them. */
function PetsAdmin({ pets, onSave }: { pets: Pets; onSave: (p: Pets) => Promise<void> }) {
  const pad = (l: string[]) => [...l, ...Array(PET_SAYINGS_MAX).fill('')].slice(0, PET_SAYINGS_MAX);
  const [form, setForm] = useState(() => ({
    dog: { ...pets.dog, sayings: pad(pets.dog.sayings) },
    cat: { ...pets.cat, sayings: pad(pets.cat.sayings) },
  }));
  const clean: Pets = {
    dog: {
      name: form.dog.name.trim(),
      sayings: form.dog.sayings.map((x) => x.trim()).filter(Boolean),
    },
    cat: {
      name: form.cat.name.trim(),
      sayings: form.cat.sayings.map((x) => x.trim()).filter(Boolean),
    },
  };
  const valid = (['dog', 'cat'] as const).every((k) => clean[k].name && clean[k].sayings.length);
  return (
    <section className={`${card} flex flex-col gap-3`}>
      <div className="font-display text-xl">Pets</div>
      <p className="text-sm text-muted">
        The dog and cat hang out by the barns and follow guests for a bit (the cat only sometimes).
        Talk to one and you hear the next line. The dog gives the bone quest; the cat only eats
        cheese.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['dog', 'cat'] as const).map((k) => (
          <div key={k} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <label className="flex flex-col gap-1 text-sm">
              {k === 'dog' ? 'Dog’s name' : 'Cat’s name'}
              <input
                maxLength={30}
                value={form[k].name}
                onChange={(e) => setForm((f) => ({ ...f, [k]: { ...f[k], name: e.target.value } }))}
                className="rounded border border-line bg-surface px-2 py-1.5 text-sm"
              />
            </label>
            <span className="text-sm">What they say</span>
            {form[k].sayings.map((line, i) => (
              <input
                key={i}
                aria-label={`${k} line ${i + 1}`}
                maxLength={160}
                value={line}
                placeholder={i === 0 ? (k === 'dog' ? '*wags tail*' : '*slow blink*') : 'Optional'}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    [k]: {
                      ...f[k],
                      sayings: f[k].sayings.map((x, m) => (m === i ? e.target.value : x)),
                    },
                  }))
                }
                className="rounded border border-line bg-surface px-2 py-1.5 text-sm"
              />
            ))}
          </div>
        ))}
      </div>
      <button
        className="self-start rounded-full bg-accent px-4 py-1.5 text-sm text-surface disabled:opacity-30"
        disabled={!valid}
        onClick={() => void onSave(clean)}
      >
        Save pets
      </button>
    </section>
  );
}
