'use client';

import Link from 'next/link';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarLook } from '@wedding/schema/avatar';
import { CharacterCreator, Preview } from '../_game/character-creator';
import type { ContentSection, Household } from '../_guest/types';
import { ReportProblem } from '../_guest/report-problem';
import { type Page, pagesFor } from './dialog';
import { RsvpChat } from './rsvp-chat';

type Controls = { dx: number; dy: number; action: boolean; locked: boolean };
type NpcLite = { id: string; name: string; topic: string; message?: string | undefined };

export interface Couple {
  slot: number;
  name: string;
  look: AvatarLook;
  weddingOutfit: 'suit' | 'dress';
  message: string;
}
export interface Player {
  id: string;
  name: string;
  look: AvatarLook | null;
  coupleSlot?: number;
  weddingOutfit?: 'suit' | 'dress';
  message?: string | null;
  messageStatus?: 'pending' | 'approved' | 'hidden' | null;
}
export interface Other {
  id: string;
  firstName: string;
  look: AvatarLook;
  message: string | null;
}

/**
 * Who's playing? → (make a character) → play. Guests pick a household member; the couple plays
 * as themselves from admin.
 */
export function PlayClient({
  mode,
  greeting,
  sections,
  players: initialPlayers,
  couple,
  others,
  weddingMode,
  household,
}: {
  mode: 'guest' | 'couple';
  greeting: string;
  sections: ContentSection[];
  players: Player[];
  couple: Couple[];
  others: Other[];
  weddingMode: boolean;
  household: Household | null;
}) {
  const [players, setPlayers] = useState(initialPlayers);
  const [stage, setStage] = useState<
    { kind: 'pick' } | { kind: 'create' | 'play'; player: Player }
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
        household={household}
        onExit={players.length > 1 ? () => setStage({ kind: 'pick' }) : undefined}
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
        <h1 className="font-display text-3xl">Make {p.name}’s character</h1>
        {error && <p className="text-sm text-rave">{error}</p>}
        <CharacterCreator
          initial={p.look}
          busy={busy}
          saveLabel="Save and play"
          onSave={async (look) => {
            setBusy(true);
            setError(null);
            try {
              const res = await fetch(`/api/guest/avatars/${p.id}`, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ look }),
              });
              if (!res.ok) throw new Error();
              const next = { ...p, look };
              setPlayers((ps) => ps.map((x) => (x.id === p.id ? next : x)));
              setStage({ kind: 'play', player: next });
            } catch {
              setError('That didn’t save. Try again in a minute.');
            } finally {
              setBusy(false);
            }
          }}
        />
        <button className="text-sm text-muted underline" onClick={() => setStage({ kind: 'pick' })}>
          Back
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

/** The Phaser game (loaded on demand) plus DOM overlays: dialog box and touch controls. */
function GameView({
  greeting,
  sections,
  look,
  outfit,
  couple,
  others,
  weddingMode,
  household,
  onExit,
}: {
  greeting: string;
  sections: ContentSection[];
  look: AvatarLook;
  outfit: { wedding: 'suit' | 'dress' } | undefined;
  couple: Couple[];
  others: Other[];
  weddingMode: boolean;
  household: Household | null;
  onExit: (() => void) | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls>({ dx: 0, dy: 0, action: false, locked: false });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState<NpcLite | null>(null);
  const [dialog, setDialog] = useState<{ npc: NpcLite; pages: Page[]; i: number } | null>(null);
  const ctx = useRef({ greeting, sections });
  const world = useRef({ look, outfit, couple, others, weddingMode });
  const [hh, setHh] = useState(household);
  const hhRef = useRef(household);
  const [rsvpOpen, setRsvpOpen] = useState(false);
  const pos = useRef({ x: 0, y: 0 });

  const openDialog = useCallback((npc: NpcLite) => {
    controls.current.locked = true;
    // The DJ runs the RSVP as a conversation (guests only; the couple doesn't RSVP).
    if (npc.topic === 'rsvp' && hhRef.current) {
      setRsvpOpen(true);
      return;
    }
    setDialog({
      npc,
      pages: pagesFor(npc.topic, ctx.current.sections, ctx.current.greeting, npc),
      i: 0,
    });
  }, []);

  const close = useCallback(() => {
    setDialog(null);
    // Release on the next frame so the key that closed the dialog doesn't reopen it.
    setTimeout(() => (controls.current.locked = false), 150);
  }, []);

  useEffect(() => {
    let handle: { destroy(): void } | undefined;
    let cancelled = false;
    import('@wedding/game')
      .then(({ startGame }) => {
        if (cancelled || !host.current) return;
        handle = startGame(host.current, {
          controls: controls.current,
          onTalk: (n) => openDialog(n),
          onHint: (n) => setHint(n),
          onMove: (p) => (pos.current = p),
          ...world.current,
        });
        setLoading(false);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      handle?.destroy();
    };
  }, [openDialog]);

  // Keyboard for the dialog: Space/Enter/E = next, Escape = close.
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (['Space', 'Enter', 'KeyE'].includes(e.code)) {
        e.preventDefault();
        setDialog((d) => (d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : (close(), null)));
      } else if (e.code === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, close]);

  const setDir = useCallback((dx: number, dy: number) => {
    controls.current.dx = dx;
    controls.current.dy = dy;
  }, []);
  const pressA = useCallback(() => {
    controls.current.action = true;
  }, []);
  const page = dialog?.pages[dialog.i];

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-bg">
      <div ref={host} className="absolute inset-0" aria-label="Game" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3">
        <span className="pointer-events-auto flex gap-2">
          <Link href="/" className="rounded-full bg-surface/90 px-4 py-2 text-sm">
            ← Back to site
          </Link>
          {onExit && (
            <button className="rounded-full bg-surface/90 px-4 py-2 text-sm" onClick={onExit}>
              Switch player
            </button>
          )}
          {household && (
            <ReportProblem
              defaultCategory="game"
              extraContext={() => ({ game: { ...pos.current } })}
            />
          )}
        </span>
        {hint && !dialog && (
          <span className="rounded-full bg-surface/90 px-3 py-1 text-xs text-accent">
            Talk to {hint.name}
          </span>
        )}
      </div>

      {(loading || failed) && (
        <div className="absolute inset-0 flex items-center justify-center text-muted">
          {failed
            ? 'The game couldn’t load. The rest of the site works without it.'
            : 'Lighting the lanterns…'}
        </div>
      )}

      {/* Touch controls (hidden on devices with a fine pointer, e.g. a mouse) */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 [@media(pointer:fine)]:hidden">
        <DPad setDir={setDir} />
        <button
          aria-label="Talk"
          className="mb-6 flex h-20 w-20 select-none items-center justify-center rounded-full border-4 border-accent bg-surface/90 font-display text-2xl text-accent active:bg-accent active:text-surface"
          onPointerDown={(e) => {
            e.preventDefault();
            if (dialog)
              setDialog((d) =>
                d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : (close(), null),
              );
            else pressA();
          }}
        >
          A
        </button>
      </div>

      {rsvpOpen && hh && (
        <RsvpChat
          initial={hh}
          onSaved={(next) => {
            hhRef.current = next;
            setHh(next);
          }}
          onClose={() => {
            setRsvpOpen(false);
            setTimeout(() => (controls.current.locked = false), 150);
          }}
        />
      )}

      {dialog && page && (
        <div
          role="dialog"
          aria-label={dialog.npc.name}
          className="absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl sm:bottom-6"
        >
          <div className="text-xs uppercase tracking-widest text-accent">{dialog.npc.name}</div>
          {page.title && <div className="mt-1 font-display text-xl">{page.title}</div>}
          <div className="mt-1 max-h-48 overflow-y-auto">
            {page.lines.map((l, i) => (
              <p key={i} className="whitespace-pre-line text-sm leading-relaxed">
                {l}
              </p>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            {page.link ? (
              <Link
                href={page.link.href}
                className="rounded-full border border-accent px-3 py-1 text-sm"
              >
                {page.link.label}
              </Link>
            ) : (
              <span className="text-xs text-muted">
                {dialog.i + 1}/{dialog.pages.length}
              </span>
            )}
            <div className="flex gap-2">
              <button className="rounded-full px-3 py-1 text-sm text-muted" onClick={close}>
                Close
              </button>
              {dialog.i < dialog.pages.length - 1 && (
                <button
                  className="rounded-full bg-accent px-4 py-1 text-sm text-surface"
                  onClick={() => setDialog({ ...dialog, i: dialog.i + 1 })}
                >
                  Next ▸
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const pad =
  'flex h-14 w-14 select-none items-center justify-center rounded-xl bg-surface/80 text-xl text-text active:bg-accent active:text-surface';

/** Hold-to-walk arrow pad for touch screens. */
function DPad({ setDir }: { setDir: (dx: number, dy: number) => void }) {
  const btn = (label: string, glyph: string, dx: number, dy: number) => (
    <button
      aria-label={label}
      className={pad}
      onPointerDown={(e: PointerEvent) => {
        e.preventDefault();
        (e.target as Element).setPointerCapture?.(e.pointerId);
        setDir(dx, dy);
      }}
      onPointerUp={() => setDir(0, 0)}
      onPointerCancel={() => setDir(0, 0)}
    >
      {glyph}
    </button>
  );
  return (
    <div className="grid grid-cols-3 gap-1">
      <span />
      {btn('Up', '▲', 0, -1)}
      <span />
      {btn('Left', '◀', -1, 0)}
      <span />
      {btn('Right', '▶', 1, 0)}
      <span />
      {btn('Down', '▼', 0, 1)}
      <span />
    </div>
  );
}
