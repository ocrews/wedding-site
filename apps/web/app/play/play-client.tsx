'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CharacterCreator, Preview } from '../_game/character-creator';
import type { Ghost } from '@wedding/schema/avatar';
import type { Pets } from '@wedding/schema/game';
import type { ContentSection, Household } from '../_guest/types';
import { GameView } from './game-view';
import type { Couple, Other, Player } from './types';

export type { Couple, Other, Player } from './types';

/**
 * Who's playing? → (make a character) → play. Guests pick a household member; the couple plays
 * as themselves from admin. The game itself is in game-view.tsx.
 */
export function PlayClient({
  mode,
  greeting,
  sections,
  players: initialPlayers,
  couple,
  others,
  weddingMode,
  funHint,
  ghosts,
  pets,
  household,
}: {
  mode: 'guest' | 'couple';
  greeting: string;
  sections: ContentSection[];
  players: Player[];
  couple: Couple[];
  others: Other[];
  weddingMode: boolean;
  funHint?: string | undefined;
  ghosts?: Ghost[] | undefined;
  pets?: Pets | undefined;
  household: Household | null;
}) {
  const [players, setPlayers] = useState(initialPlayers);
  const [stage, setStage] = useState<
    { kind: 'pick' } | { kind: 'create' | 'play'; player: Player; back?: 'pick' | 'play' }
  >(() =>
    initialPlayers.length === 1 && initialPlayers[0]!.look
      ? { kind: 'play', player: initialPlayers[0]! }
      : { kind: 'pick' },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (stage.kind === 'play' && stage.player.look) {
    const p = stage.player;
    return (
      <GameView
        greeting={greeting}
        sections={sections}
        look={p.look!}
        outfit={p.coupleSlot && weddingMode ? { wedding: p.weddingOutfit ?? 'suit' } : undefined}
        couple={couple.filter((c) => c.slot !== p.coupleSlot)}
        others={others}
        weddingMode={weddingMode}
        funHint={funHint}
        ghosts={ghosts}
        pets={pets}
        household={household}
        playerId={mode === 'guest' ? p.id : null}
        playerName={p.name}
        progress={p.progress ?? null}
        onProgress={(progress) =>
          setPlayers((ps) => ps.map((x) => (x.id === p.id ? { ...x, progress } : x)))
        }
        onExit={players.length > 1 ? () => setStage({ kind: 'pick' }) : undefined}
        onChangeLook={
          mode === 'guest' ? () => setStage({ kind: 'create', player: p, back: 'play' }) : undefined
        }
      />
    );
  }

  const shell = (children: React.ReactNode) => (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center gap-6 px-4 py-10 text-center">
      <Link href="/" className="self-start text-sm text-muted underline">
        ← Back to site
      </Link>
      {children}
    </main>
  );

  if (stage.kind === 'create') {
    const p = stage.player;
    return shell(
      <>
        <h1 className="font-display text-3xl">
          {p.look ? `Change ${p.name}’s look` : `Make ${p.name}’s character`}
        </h1>
        {error && <p className="text-sm text-rave">{error}</p>}
        <CharacterCreator
          initial={p.look}
          busy={busy}
          saveLabel="Save and play"
          unlocked={p.progress?.unlocked ?? []}
          onSave={async (look) => {
            setBusy(true);
            setError(null);
            try {
              const res = await fetch(`/api/guest/avatars/${p.id}`, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ look }),
              });
              if (!res.ok) {
                const b = (await res.json().catch(() => ({}))) as { message?: string };
                throw new Error(b.message);
              }
              const next = { ...p, look };
              setPlayers((ps) => ps.map((x) => (x.id === p.id ? next : x)));
              setStage({ kind: 'play', player: next });
            } catch (e) {
              setError((e as Error).message || 'That didn’t save. Try again in a minute.');
            } finally {
              setBusy(false);
            }
          }}
        />
        <button
          className="text-sm text-muted underline"
          onClick={() =>
            setStage(
              stage.back === 'play' && p.look ? { kind: 'play', player: p } : { kind: 'pick' },
            )
          }
        >
          {stage.back === 'play' ? 'Back to the game' : 'Back'}
        </button>
      </>,
    );
  }

  return shell(
    <>
      <h1 className="font-display text-3xl">Who’s playing?</h1>
      {mode === 'couple' && players.length === 0 && (
        <p className="text-muted">
          Make your characters first in{' '}
          <Link className="underline" href="/admin">
            Admin → Game
          </Link>
          .
        </p>
      )}
      <ul className="flex w-full flex-col gap-3">
        {players.map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 text-left"
          >
            <div className="flex h-[72px] w-12 items-center justify-center">
              {p.look ? (
                <Preview look={p.look} scale={3} dirs={['down']} />
              ) : (
                <span className="text-3xl text-muted">?</span>
              )}
            </div>
            <div className="flex-1">
              <div className="font-display text-xl">{p.name}</div>
              {!p.look && <div className="text-xs text-muted">No character yet</div>}
              {mode === 'guest' && p.look && (
                <MessageEditor
                  player={p}
                  onSaved={(message, messageStatus) =>
                    setPlayers((ps) =>
                      ps.map((x) => (x.id === p.id ? { ...x, message, messageStatus } : x)),
                    )
                  }
                />
              )}
            </div>
            <div className="flex flex-col gap-1">
              {p.look && (
                <button
                  className="rounded-full bg-accent px-4 py-1.5 text-sm text-surface"
                  onClick={() => setStage({ kind: 'play', player: p })}
                >
                  Play
                </button>
              )}
              {mode === 'guest' && (
                <button
                  className="rounded-full border border-accent px-4 py-1.5 text-sm"
                  onClick={() => setStage({ kind: 'create', player: p })}
                >
                  {p.look ? 'Change look' : 'Make character'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {mode === 'guest' && (
        <p className="text-xs text-muted">
          Bringing someone extra? Add them in your RSVP first, then they can play too.
        </p>
      )}
    </>,
  );
}

const STATUS: Record<string, string> = {
  pending: 'Waiting for the couple to approve',
  approved: 'Showing in the game',
  hidden: 'Not shown',
};

/** One congrats message per guest; other players see it once the couple approves it. */
function MessageEditor({
  player,
  onSaved,
}: {
  player: Player;
  onSaved: (message: string | null, status: Player['messageStatus']) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(player.message ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <div className="mt-1 text-xs text-muted">
        {player.message ? (
          <>
            “{player.message}”{' '}
            <span className="opacity-70">· {STATUS[player.messageStatus ?? ''] ?? ''}</span>{' '}
          </>
        ) : null}
        <button className="underline" onClick={() => setOpen(true)}>
          {player.message ? 'Edit message' : 'Leave a congrats message'}
        </button>
      </div>
    );
  return (
    <form
      className="mt-2 flex flex-col gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const res = await fetch(`/api/guest/avatars/${player.id}/message`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: text }),
          });
          const out = (await res.json()) as {
            message: string | null;
            messageStatus: Player['messageStatus'];
          };
          if (!res.ok) throw new Error();
          onSaved(out.message, out.messageStatus);
          setOpen(false);
        } catch {
          setError('That didn’t save. Try again?');
        } finally {
          setBusy(false);
        }
      }}
    >
      <textarea
        className="h-20 w-full rounded-lg border border-line bg-bg px-2 py-1 text-sm"
        maxLength={280}
        placeholder="Other players will see this when they talk to you"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center gap-2 text-xs">
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-accent px-3 py-1 text-surface"
        >
          Save
        </button>
        <button type="button" className="underline" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <span className="text-muted">
          {280 - text.length} left · the couple approves messages first
        </span>
      </div>
      {error && <span className="text-xs text-rave">{error}</span>}
    </form>
  );
}
