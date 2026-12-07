'use client';

import { useState } from 'react';
import type { ExtraGuest, Household, InvitedGuest, Song } from '../_guest/types';

// RSVP as a conversation with the DJ: one question at a time, then the same PUT /guest/rsvp as
// the form on the main page (idempotent, versioned). Starts from the household's current answers.

type Step =
  | { kind: 'intro' }
  | { kind: 'guest'; i: number }
  | { kind: 'extras' }
  | { kind: 'addExtra' }
  | { kind: 'details' }
  | { kind: 'songs' }
  | { kind: 'addSong'; songKind: 'dj' | 'karaoke' }
  | { kind: 'review' }
  | { kind: 'done' };

const btn =
  'rounded-full border-2 border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-surface';
const solid = 'rounded-full bg-accent px-5 py-2 text-sm text-surface disabled:opacity-50';
const field = 'w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-text';
const ghost = 'text-sm text-muted underline';

export function RsvpChat({
  initial,
  onClose,
  onSaved,
}: {
  initial: Household;
  onClose: () => void;
  onSaved: (h: Household) => void;
}) {
  const [h, setH] = useState(initial);
  const [invited, setInvited] = useState<InvitedGuest[]>(initial.invited);
  const [extras, setExtras] = useState<ExtraGuest[]>(initial.extras);
  const [songs, setSongs] = useState<Song[]>(initial.songs);
  const [step, setStep] = useState<Step>({ kind: 'intro' });
  const [draftName, setDraftName] = useState('');
  const [draftKid, setDraftKid] = useState(false);
  const [draftSong, setDraftSong] = useState({
    title: '',
    artist: '',
    singer: 'me' as Song['singer'],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());

  const coming = invited.filter((g) => g.attending).length + extras.length;
  // Same rule as the API, so a typo is caught here instead of failing at "Send it!".
  const badEmail = invited.find(
    (g) => g.attending && g.email?.trim() && !EMAIL_RE.test(g.email.trim()),
  );
  const next = (s: Step) => {
    setError(null);
    setStep(s);
  };
  const afterGuests = () =>
    next(
      h.maxExtraGuests > 0
        ? { kind: 'extras' }
        : coming > 0
          ? { kind: 'details' }
          : { kind: 'songs' },
    );

  const send = async () => {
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
            attending: attending === true,
            email,
            dietary,
          })),
          extras: extras.map(({ id, firstName, ageGroup, dietary }) => ({
            id,
            firstName,
            ageGroup,
            dietary,
          })),
          songs: songs.map((s) => ({
            ...s,
            singer: s.kind === 'karaoke' ? (s.singer ?? 'me') : null,
          })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as Household & {
        message?: string;
        issues?: { path: string; message: string }[];
      };
      if (res.ok) {
        setH(body);
        onSaved(body);
        next({ kind: 'done' });
        return;
      }
      if (res.status === 409) {
        const latest = await fetch('/api/guest/me', { cache: 'no-store' });
        if (latest.ok) {
          const l = (await latest.json()) as Household;
          setH(l);
          setInvited(l.invited);
          setExtras(l.extras);
          setSongs(l.songs);
          setKey(crypto.randomUUID());
          next({ kind: 'intro' });
        }
      }
      setError(
        body.message ??
          explain(body.issues?.[0], invited, extras) ??
          'That didn’t save. Try again?',
      );
    } catch {
      setError('Can’t reach the booth right now. Try again in a minute.');
    } finally {
      setBusy(false);
    }
  };

  let say: string;
  let body: React.ReactNode = null;
  switch (step.kind) {
    case 'intro':
      say = initial.responded
        ? 'You’re already on the list! Want to change anything?'
        : 'Yo! Let’s get your crew on the list. Takes a minute.';
      body = (
        <div className="flex gap-2">
          <button
            className={solid}
            onClick={() => next(invited.length ? { kind: 'guest', i: 0 } : { kind: 'extras' })}
          >
            {initial.responded ? 'Update RSVP' : 'Let’s go'}
          </button>
          <button className={ghost} onClick={onClose}>
            Later
          </button>
        </div>
      );
      break;
    case 'guest': {
      const g = invited[step.i]!;
      say = `Is ${g.firstName} coming?`;
      const answer = (yes: boolean) => {
        setInvited((gs) => gs.map((x, j) => (j === step.i ? { ...x, attending: yes } : x)));
        setKey(crypto.randomUUID());
        if (step.i + 1 < invited.length) next({ kind: 'guest', i: step.i + 1 });
        else afterGuests();
      };
      body = (
        <div className="flex gap-2">
          <button className={g.attending === true ? solid : btn} onClick={() => answer(true)}>
            Joyfully yes
          </button>
          <button className={g.attending === false ? solid : btn} onClick={() => answer(false)}>
            Sadly no
          </button>
        </div>
      );
      break;
    }
    case 'extras':
      say = extras.length
        ? `Bringing ${extras.map((x) => x.firstName).join(', ')}. Anyone else? (up to ${h.maxExtraGuests})`
        : `Bringing anyone else? You can add up to ${h.maxExtraGuests}.`;
      body = (
        <div className="flex flex-col gap-2">
          {extras.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {extras.map((x, i) => (
                <li
                  key={x.id ?? `n${i}`}
                  className="rounded-full border border-line px-3 py-1 text-sm"
                >
                  {x.firstName} {x.ageGroup === 'child' ? '(kid)' : ''}{' '}
                  <button
                    aria-label={`Remove ${x.firstName}`}
                    className="ml-1 text-muted"
                    onClick={() => {
                      setExtras((xs) => xs.filter((_, j) => j !== i));
                      setKey(crypto.randomUUID());
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            {extras.length < h.maxExtraGuests && (
              <button className={btn} onClick={() => next({ kind: 'addExtra' })}>
                + Add someone
              </button>
            )}
            <button
              className={solid}
              onClick={() => next(coming > 0 ? { kind: 'details' } : { kind: 'songs' })}
            >
              {extras.length ? 'That’s everyone' : 'No one else'}
            </button>
          </div>
        </div>
      );
      break;
    case 'addExtra':
      say = 'Who are you bringing?';
      body = (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draftName.trim()) return;
            setExtras((xs) => [
              ...xs,
              {
                firstName: draftName.trim(),
                ageGroup: draftKid ? 'child' : 'adult',
                dietary: null,
              },
            ]);
            setKey(crypto.randomUUID());
            setDraftName('');
            setDraftKid(false);
            next({ kind: 'extras' });
          }}
        >
          <input
            autoFocus
            className={field}
            placeholder="Their name"
            maxLength={80}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={!draftKid ? solid : btn}
              onClick={() => setDraftKid(false)}
            >
              Adult
            </button>
            <button
              type="button"
              className={draftKid ? solid : btn}
              onClick={() => setDraftKid(true)}
            >
              Kid
            </button>
            <button type="submit" className={solid} disabled={!draftName.trim()}>
              Add
            </button>
          </div>
        </form>
      );
      break;
    case 'details': {
      say = 'Want updates, or have food needs? (all optional)';
      const coming1 = invited.map((g, i) => ({ g, i })).filter(({ g }) => g.attending);
      body = (
        <div className="flex max-h-56 flex-col gap-3 overflow-y-auto pr-1">
          {coming1.map(({ g, i }) => (
            <div key={g.id} className="flex flex-col gap-1">
              <span className="text-xs text-muted">{g.firstName}</span>
              <input
                className={field}
                type="email"
                inputMode="email"
                placeholder="Email for updates"
                value={g.email ?? ''}
                onChange={(e) =>
                  setInvited((gs) =>
                    gs.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)),
                  )
                }
              />
              <input
                className={field}
                placeholder="Dietary needs"
                maxLength={500}
                value={g.dietary ?? ''}
                onChange={(e) =>
                  setInvited((gs) =>
                    gs.map((x, j) => (j === i ? { ...x, dietary: e.target.value } : x)),
                  )
                }
              />
            </div>
          ))}
          {extras.map((x, i) => (
            <div key={x.id ?? `n${i}`} className="flex flex-col gap-1">
              <span className="text-xs text-muted">{x.firstName}</span>
              <input
                className={field}
                placeholder="Dietary needs"
                maxLength={500}
                value={x.dietary ?? ''}
                onChange={(e) =>
                  setExtras((xs) =>
                    xs.map((y, j) => (j === i ? { ...y, dietary: e.target.value } : y)),
                  )
                }
              />
            </div>
          ))}
          <button
            className={`${solid} self-start`}
            onClick={() => {
              if (badEmail) {
                setError(
                  `${badEmail.firstName}’s email doesn’t look right. Try name@example.com, or leave it blank.`,
                );
                return;
              }
              setKey(crypto.randomUUID());
              next({ kind: 'songs' });
            }}
          >
            Next
          </button>
        </div>
      );
      break;
    }
    case 'songs':
      say = songs.length
        ? `Got ${songs.length} request${songs.length === 1 ? '' : 's'}. More?`
        : 'Any song requests for the night?';
      body = (
        <div className="flex flex-col gap-2">
          {songs.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {songs.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span>
                    {s.kind === 'karaoke' ? '🎤' : '🎧'} {s.title} ·{' '}
                    <span className="text-muted">{s.artist}</span>
                  </span>
                  <button
                    aria-label="Remove song"
                    className="text-muted"
                    onClick={() => {
                      setSongs((ss) => ss.filter((_, j) => j !== i));
                      setKey(crypto.randomUUID());
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {songs.length < 6 && (
              <>
                <button className={btn} onClick={() => next({ kind: 'addSong', songKind: 'dj' })}>
                  🎧 DJ, play this
                </button>
                <button
                  className={btn}
                  onClick={() => next({ kind: 'addSong', songKind: 'karaoke' })}
                >
                  🎤 I’ll sing it
                </button>
              </>
            )}
            <button className={solid} onClick={() => next({ kind: 'review' })}>
              {songs.length ? 'Done' : 'No requests'}
            </button>
          </div>
        </div>
      );
      break;
    case 'addSong':
      say =
        step.songKind === 'dj' ? 'What should I spin?' : 'A karaoke legend! What are you singing?';
      body = (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draftSong.title.trim() || !draftSong.artist.trim()) return;
            setSongs((ss) => [
              ...ss,
              {
                kind: step.songKind,
                title: draftSong.title.trim(),
                artist: draftSong.artist.trim(),
                singer: step.songKind === 'karaoke' ? draftSong.singer : null,
              },
            ]);
            setKey(crypto.randomUUID());
            setDraftSong({ title: '', artist: '', singer: 'me' });
            next({ kind: 'songs' });
          }}
        >
          <input
            autoFocus
            className={field}
            placeholder="Song"
            maxLength={200}
            value={draftSong.title}
            onChange={(e) => setDraftSong((d) => ({ ...d, title: e.target.value }))}
          />
          <input
            className={field}
            placeholder="Artist"
            maxLength={200}
            value={draftSong.artist}
            onChange={(e) => setDraftSong((d) => ({ ...d, artist: e.target.value }))}
          />
          {step.songKind === 'karaoke' && (
            <select
              className={field}
              value={draftSong.singer ?? 'me'}
              onChange={(e) =>
                setDraftSong((d) => ({ ...d, singer: e.target.value as Song['singer'] }))
              }
            >
              <option value="me">I’m singing</option>
              <option value="us">Our group is singing</option>
              <option value="couple">I want the newlyweds to sing it</option>
            </select>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              className={solid}
              disabled={!draftSong.title.trim() || !draftSong.artist.trim()}
            >
              Add
            </button>
            <button type="button" className={ghost} onClick={() => next({ kind: 'songs' })}>
              Never mind
            </button>
          </div>
        </form>
      );
      break;
    case 'review':
      say =
        coming > 0
          ? `So that’s ${coming} coming. Lock it in?`
          : 'Nobody can make it? We’ll miss you. Send it?';
      body = (
        <div className="flex flex-col gap-2 text-sm">
          <ul>
            {invited.map((g) => (
              <li key={g.id}>
                {g.attending ? '✓' : '✗'} {g.firstName}
              </li>
            ))}
            {extras.map((x, i) => (
              <li key={x.id ?? `n${i}`}>✓ {x.firstName}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className={solid} disabled={busy} onClick={send}>
              {busy ? 'Sending…' : 'Send it!'}
            </button>
            <button
              className={ghost}
              onClick={() => next(invited.length ? { kind: 'guest', i: 0 } : { kind: 'extras' })}
            >
              Start over
            </button>
          </div>
        </div>
      );
      break;
    case 'done':
      say =
        coming > 0
          ? 'You’re on the list! See you on the dance floor. 🪩'
          : 'Got it. We’ll miss you, thanks for letting us know.';
      body = (
        <button className={solid} onClick={onClose}>
          Back to the party
        </button>
      );
      break;
  }

  return (
    <div
      role="dialog"
      aria-label="The DJ"
      className="absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl sm:bottom-6"
    >
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-widest text-accent">The DJ · RSVP</div>
        <button className="text-sm text-muted" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="mt-1 font-display text-lg">{say}</p>
      <div className="mt-3">{body}</div>
      {error && <p className="mt-2 text-sm text-rave">{error}</p>}
    </div>
  );
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Turns the API's first validation issue (e.g. `invited.0.email`) into a sentence naming the guest. */
function explain(
  issue: { path: string; message: string } | undefined,
  invited: { firstName: string }[],
  extras: { firstName: string }[],
): string | null {
  if (!issue) return null;
  const [list, idx, field] = issue.path.split('.');
  const who = (list === 'invited' ? invited : list === 'extras' ? extras : [])[Number(idx)]
    ?.firstName;
  if (field === 'email')
    return `${who ?? 'One'}’s email doesn’t look right. Fix it or leave it blank.`;
  if (list === 'songs')
    return 'One of the song requests is missing something. Check it and try again.';
  return who ? `Something about ${who}’s answer didn’t save (${issue.message}).` : null;
}
