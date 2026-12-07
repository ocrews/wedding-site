'use client';

import Link from 'next/link';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarLook } from '@wedding/schema/avatar';
import {
  GAMES,
  type GameId,
  type GameProgress,
  GNOME_IDS,
  type ProgressEvent,
  type QuestId,
  QUESTS,
  type UnlockId,
} from '@wedding/schema/game';
import { CharacterCreator, Preview } from '../_game/character-creator';
import type { ContentSection, Household } from '../_guest/types';
import { ReportProblem } from '../_guest/report-problem';
import { type Page, pagesFor } from './dialog';
import {
  Backpack,
  Leaderboard,
  MinigameResult,
  PhotoBooth,
  type ScoreResult,
  type Toast,
  Toasts,
  Trivia,
  unlockText,
} from './extras';
import { RsvpChat } from './rsvp-chat';

type MinigameId = 'dance' | 'fishing' | 'cornhole' | 'fireflies';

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
  progress?: GameProgress;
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
        playerId={mode === 'guest' ? p.id : null}
        playerName={p.name}
        progress={p.progress ?? null}
        onProgress={(progress) =>
          setPlayers((ps) => ps.map((x) => (x.id === p.id ? { ...x, progress } : x)))
        }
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

type Modal =
  | { kind: 'board'; start?: GameId }
  | { kind: 'trivia' }
  | { kind: 'photo' }
  | { kind: 'backpack' }
  | { kind: 'result'; game: MinigameId; score: number; result: ScoreResult | null };

type GameMod = typeof import('@wedding/game');
type Handle = ReturnType<GameMod['startGame']>;
type Pickup = Parameters<NonNullable<Parameters<GameMod['startGame']>[1]['onPickup']>>[0];

const SOUND_KEY = 'wedding-game-sound';
const readSound = () => {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
};

/** Quest lines per step (0 = offer, 1 = looking, 2 = found it, 3 = done). */
const QUEST_LINES: Record<QuestId, [string, string, string, string]> = {
  lantern: [
    'The path to the tent gets dark after sunset. Could you fetch my spare lantern? I left it by the little shed up north.',
    'Any luck? The lantern should be right by the little shed, north of the barn.',
    'My lantern! The path is all lit now. Here, keep one for yourself.',
    'Thanks again for lighting the path!',
  ],
  record: [
    'Disaster! My lucky record is missing. Last I saw it, it was in the back corner of the tent.',
    'Still no record… try the far back corner of the tent, behind the barrels.',
    'THAT’S my record! You’re a legend. Take these, you’ve earned them.',
    'Lucky record’s back in the crate. You rock!',
  ],
  apple: [
    'The horse has been so good all day. Could you find her an apple? There’s a tree out west in the meadow.',
    'The apple tree’s out west, past the tent. Look near the trees.',
    'Crunch! She loves it. You’ve earned this hat, partner.',
    'She’s still talking about that apple.',
  ],
};
const QUEST_OF: Record<string, QuestId> = { inn: 'lantern', dj: 'record', stable: 'apple' };
const GIVER_NAME: Record<QuestId, string> = {
  lantern: 'the Innkeeper',
  record: 'the DJ',
  apple: 'the Stablehand',
};

/** The Phaser game (loaded on demand) plus DOM overlays: dialogs, modals and touch controls. */
function GameView({
  greeting,
  sections,
  look,
  outfit,
  couple,
  others,
  weddingMode,
  household,
  playerId,
  playerName,
  progress: initialProgress,
  onProgress,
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
  /** Guest id for saving progress; null for the couple (practice, nothing saved). */
  playerId: string | null;
  playerName: string;
  progress: GameProgress | null;
  onProgress: (p: GameProgress) => void;
  onExit: (() => void) | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls>({ dx: 0, dy: 0, action: false, locked: false });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState<NpcLite | null>(null);
  const [dialog, setDialog] = useState<{ npc: NpcLite; pages: Page[]; i: number } | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [playing, setPlaying] = useState<MinigameId | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sound, setSound] = useState(false);
  const [emotes, setEmotes] = useState(false);
  const ctx = useRef({ greeting, sections });
  const [progress, setProgressState] = useState<GameProgress>(
    initialProgress ?? { unlocked: [], gnomes: [], quests: {}, best: {} },
  );
  const progressRef = useRef(progress);
  const world = useRef({ look, outfit, couple, others, weddingMode, progress });
  const [hh, setHh] = useState(household);
  const hhRef = useRef(household);
  const [rsvpOpen, setRsvpOpen] = useState(false);
  const pos = useRef({ x: 0, y: 0 });
  const handle = useRef<Handle | null>(null);
  const mod = useRef<GameMod | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((text: string | null) => {
    if (!text) return;
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const applyProgress = useCallback(
    (p: GameProgress) => {
      progressRef.current = p;
      setProgressState(p);
      handle.current?.setProgress(p);
      onProgress(p);
    },
    [onProgress],
  );

  /** Save a progress event (guests) or just apply it locally (the couple's practice run). */
  const event = useCallback(
    async (ev: ProgressEvent, local: (p: GameProgress) => GameProgress) => {
      const optimistic = local(progressRef.current);
      applyProgress(optimistic);
      if (!playerId) return null;
      try {
        const res = await fetch(`/api/guest/play/${playerId}/progress`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(ev),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { unlocked: UnlockId | null; progress: GameProgress };
        applyProgress(body.progress);
        if (body.unlocked) {
          mod.current?.chip.sfx('unlock');
          toast(unlockText(body.unlocked));
        }
        return body;
      } catch {
        return null;
      }
    },
    [applyProgress, playerId, toast],
  );

  const setQuest = useCallback(
    (quest: QuestId, step: 1 | 2 | 3) =>
      event({ event: 'quest', quest, step }, (p) => ({
        ...p,
        quests: { ...p.quests, [quest]: step },
      })),
    [event],
  );

  const startMinigame = useCallback(async (id: MinigameId) => {
    const h = handle.current;
    if (!h) return;
    setDialog(null);
    setModal(null);
    setPlaying(id);
    controls.current.locked = true;
    const score = await h.play(id);
    setPlaying(null);
    if (score == null) return;
    setModal({ kind: 'result', game: id, score, result: null });
  }, []);

  // Save a finished minigame's score (guests).
  useEffect(() => {
    if (modal?.kind !== 'result' || modal.result || !playerId) return;
    let alive = true;
    const { game, score } = modal;
    fetch(`/api/guest/play/${playerId}/score`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ game, score }),
    })
      .then((r) => r.json())
      .then((body: ScoreResult & { message?: string; error?: string }) => {
        if (!alive) return;
        if (body.error) {
          toast(body.message ?? 'That score didn’t save.');
          setModal((m) =>
            m?.kind === 'result'
              ? { ...m, result: { best: 0, newBest: false, unlocked: null } }
              : m,
          );
          return;
        }
        setModal((m) => (m?.kind === 'result' ? { ...m, result: body } : m));
        if (body.progress) applyProgress(body.progress);
        if (body.unlocked) mod.current?.chip.sfx('unlock');
      })
      .catch(() => alive && toast('That score didn’t save.'));
    return () => {
      alive = false;
    };
  }, [modal, playerId, applyProgress, toast]);

  const openDialog = useCallback(
    (npc: NpcLite) => {
      controls.current.locked = true;
      mod.current?.chip.sfx('blip');
      const p = progressRef.current;
      const say = (pages: Page[]) => setDialog({ npc, pages, i: 0 });

      if (npc.topic === 'scores') return setModal({ kind: 'board' });
      if (npc.topic === 'photo') return setModal({ kind: 'photo' });
      if (npc.topic === 'trivia')
        return say([
          {
            lines: [
              'Think you know the couple? Answer my questions!',
              p.best.trivia != null
                ? `Your score: ${p.best.trivia}. You can play again for fun.`
                : 'Only your first try counts for the scoreboard.',
            ],
            actions: [
              { label: 'Start quiz', run: () => setModal({ kind: 'trivia' }) },
              { label: 'Scoreboard', run: () => setModal({ kind: 'board', start: 'trivia' }) },
            ],
          },
        ]);
      if (npc.topic.startsWith('play:')) {
        const game = npc.topic.slice(5) as MinigameId;
        const best = p.best[game];
        return say([
          {
            title: GAMES[game].name,
            lines: [
              PITCH[game],
              best != null ? `Your best: ${best} ${GAMES[game].unit}.` : 'You haven’t played yet.',
            ],
            actions: [
              { label: 'Play', run: () => void startMinigame(game) },
              { label: 'Scoreboard', run: () => setModal({ kind: 'board', start: game }) },
            ],
          },
        ]);
      }

      // Quest givers: the quest comes first, then their usual chat.
      const quest = QUEST_OF[npc.id];
      const questPages: Page[] = [];
      if (quest) {
        const step = p.quests[quest] ?? 0;
        const lines = QUEST_LINES[quest];
        if (step === 0)
          questPages.push({
            title: QUESTS[quest].name,
            lines: [lines[0]],
            actions: [
              { label: 'I’ll find it!', run: () => void setQuest(quest, 1), keepOpen: true },
            ],
          });
        else if (step === 1) questPages.push({ lines: [lines[1]] });
        else if (step === 2) {
          questPages.push({ title: QUESTS[quest].name, lines: [lines[2]] });
          void setQuest(quest, 3).then(() => mod.current?.chip.sfx('success'));
        }
      }

      // The DJ runs the RSVP as a conversation (guests only; the couple doesn't RSVP).
      if (npc.topic === 'rsvp' && hhRef.current) {
        if (!questPages.length) return setRsvpOpen(true);
        return say([
          ...questPages,
          {
            lines: ['Now, about that guest list…'],
            actions: [{ label: 'RSVP with the DJ', run: () => setRsvpOpen(true) }],
          },
        ]);
      }
      say([...questPages, ...pagesFor(npc.topic, ctx.current.sections, ctx.current.greeting, npc)]);
    },
    [setQuest, startMinigame],
  );

  const onPickup = useCallback(
    (pk: Pickup) => {
      const p = progressRef.current;
      if (pk.kind === 'gnome') {
        if (p.gnomes.includes(pk.id)) return;
        toast(`🧙 Found a gnome! (${p.gnomes.length + 1}/${GNOME_IDS.length})`);
        void event({ event: 'gnome', id: pk.id }, (q) => ({ ...q, gnomes: [...q.gnomes, pk.id] }));
      } else if (pk.kind === 'mushroom') {
        handle.current?.trip();
        toast('🍄 Whoa… the colors…');
        void event({ event: 'mushroom' }, (q) => q);
      } else {
        const quest = pk.kind as QuestId;
        if ((p.quests[quest] ?? 0) !== 1) return;
        toast(`Got the ${QUESTS[quest].item.toLowerCase()}! Take it to ${GIVER_NAME[quest]}.`);
        void setQuest(quest, 2);
      }
    },
    [event, setQuest, toast],
  );

  const close = useCallback(() => setDialog(null), []);

  // Movement is locked whenever anything is open; released a beat later so the closing key
  // doesn't immediately talk again.
  const busy = !!(dialog || modal || rsvpOpen || playing);
  useEffect(() => {
    if (busy) {
      controls.current.locked = true;
      return;
    }
    const t = setTimeout(() => (controls.current.locked = false), 150);
    return () => clearTimeout(t);
  }, [busy]);

  const onPickupRef = useRef(onPickup);
  const openDialogRef = useRef(openDialog);
  useEffect(() => {
    onPickupRef.current = onPickup;
    openDialogRef.current = openDialog;
  }, [onPickup, openDialog]);

  useEffect(() => {
    let cancelled = false;
    import('@wedding/game')
      .then((m) => {
        if (cancelled || !host.current) return;
        mod.current = m;
        handle.current = m.startGame(host.current, {
          controls: controls.current,
          onTalk: (n) => openDialogRef.current(n),
          onHint: (n) => setHint(n),
          onMove: (p) => (pos.current = p),
          onPickup: (pk) => onPickupRef.current(pk),
          ...world.current,
        });
        setLoading(false);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      handle.current?.destroy();
      handle.current = null;
      mod.current?.chip.setEnabled(false);
    };
  }, []);

  // Sound is off by default; if the player turned it on before, resume on their first tap/key.
  useEffect(() => {
    if (!readSound()) return;
    const go = () => {
      if (!mod.current) return;
      mod.current.chip.setEnabled(true);
      setSound(true);
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, []);

  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    mod.current?.chip.setEnabled(on);
    try {
      localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
    } catch {
      /* private mode: fine */
    }
  };

  // Keyboard for the dialog: Space/Enter/E = next, Escape = close.
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (['Space', 'Enter', 'KeyE'].includes(e.code)) {
        e.preventDefault();
        setDialog((d) => (d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : null));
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
  const coupleNames = couple.map((c) => c.name).join(' & ');
  const icon =
    'flex h-10 w-10 items-center justify-center rounded-full bg-surface/90 text-lg active:bg-accent';

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-bg">
      <div ref={host} className="absolute inset-0" aria-label="Game" />

      {!playing && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="pointer-events-auto flex flex-wrap gap-2">
            <Link href="/" className="rounded-full bg-surface/90 px-4 py-2 text-sm">
              ← <span className="hidden sm:inline">Back to </span>site
            </Link>
            {onExit && (
              <button className="rounded-full bg-surface/90 px-4 py-2 text-sm" onClick={onExit}>
                Switch<span className="hidden sm:inline"> player</span>
              </button>
            )}
            {household && (
              <ReportProblem
                defaultCategory="game"
                extraContext={() => ({ game: { ...pos.current } })}
              />
            )}
          </span>
          <span className="pointer-events-auto relative flex gap-2">
            <button aria-label="Emotes" className={icon} onClick={() => setEmotes((e) => !e)}>
              😀
            </button>
            <button
              aria-label="Backpack"
              className={icon}
              onClick={() => setModal({ kind: 'backpack' })}
            >
              🎒
            </button>
            <button
              aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
              aria-pressed={sound}
              className={icon}
              onClick={toggleSound}
            >
              {sound ? '🔊' : '🔇'}
            </button>
            {emotes && (
              <span className="absolute right-0 top-12 flex gap-1 rounded-full bg-surface/95 p-1 shadow-lg">
                {(
                  [
                    ['wave', '👋'],
                    ['dance', '💃'],
                    ['cheer', '🎉'],
                    ['heart', '❤️'],
                  ] as const
                ).map(([k, g]) => (
                  <button
                    key={k}
                    aria-label={k}
                    className="h-9 w-9 rounded-full text-lg hover:bg-accent/30"
                    onClick={() => {
                      handle.current?.emote(k);
                      setEmotes(false);
                    }}
                  >
                    {g}
                  </button>
                ))}
              </span>
            )}
          </span>
        </div>
      )}

      {hint && !busy && (
        <span className="pointer-events-none absolute inset-x-0 bottom-36 mx-auto w-fit rounded-full bg-surface/90 px-3 py-1 text-xs text-accent [@media(pointer:fine)]:bottom-6">
          Talk to {hint.name}
        </span>
      )}

      <Toasts toasts={toasts} />

      {(loading || failed) && (
        <div className="absolute inset-0 flex items-center justify-center text-muted">
          {failed
            ? 'The game couldn’t load. The rest of the site works without it.'
            : 'Lighting the lanterns…'}
        </div>
      )}

      {/* Touch controls (hidden on devices with a fine pointer, e.g. a mouse, and in minigames) */}
      {!playing && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 [@media(pointer:fine)]:hidden">
          <DPad setDir={setDir} />
          <button
            aria-label="Talk"
            className="mb-6 flex h-20 w-20 select-none items-center justify-center rounded-full border-4 border-accent bg-surface/90 font-display text-2xl text-accent active:bg-accent active:text-surface"
            onPointerDown={(e) => {
              e.preventDefault();
              if (dialog)
                setDialog((d) => (d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : null));
              else pressA();
            }}
          >
            A
          </button>
        </div>
      )}

      {rsvpOpen && hh && (
        <RsvpChat
          initial={hh}
          onSaved={(next) => {
            hhRef.current = next;
            setHh(next);
          }}
          onClose={() => setRsvpOpen(false)}
        />
      )}

      {modal?.kind === 'board' && (
        <Leaderboard
          onClose={() => setModal(null)}
          {...(modal.start ? { start: modal.start } : {})}
        />
      )}
      {modal?.kind === 'backpack' && (
        <Backpack progress={playerId ? progress : null} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'photo' && (
        <PhotoBooth
          look={look}
          outfit={outfit}
          caption={coupleNames ? `${playerName} · ${coupleNames}` : playerName}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'trivia' && (
        <Trivia
          guestId={playerId}
          onClose={() => setModal(null)}
          onResult={(r) => {
            if (r.progress) applyProgress(r.progress);
            if (r.unlocked) mod.current?.chip.sfx('unlock');
          }}
        />
      )}
      {modal?.kind === 'result' && (
        <MinigameResult
          game={modal.game}
          score={modal.score}
          result={modal.result}
          practice={!playerId}
          onAgain={() => void startMinigame(modal.game)}
          onBoard={() => setModal({ kind: 'board', start: modal.game })}
          onClose={() => setModal(null)}
        />
      )}

      {dialog && page && (
        <div
          role="dialog"
          aria-label={dialog.npc.name}
          className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-xl rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl sm:bottom-6"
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {page.actions ? (
              <span className="flex flex-wrap gap-2">
                {page.actions.map((a, ai) => (
                  <button
                    key={a.label}
                    className={
                      ai === 0
                        ? 'rounded-full bg-accent px-4 py-1 text-sm text-surface'
                        : 'rounded-full border border-accent px-3 py-1 text-sm'
                    }
                    onClick={() => {
                      a.run();
                      if (a.keepOpen && dialog.i < dialog.pages.length - 1)
                        setDialog({ ...dialog, i: dialog.i + 1 });
                      else close();
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </span>
            ) : page.link ? (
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
              {dialog.i < dialog.pages.length - 1 && !page.actions && (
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

const PITCH: Record<MinigameId, string> = {
  dance: 'The floor is yours! Hit the arrows on the beat.',
  fishing: 'Fish are biting today. Want to cast a line?',
  cornhole: 'Eight bags, one hole. Show me your aim!',
  fireflies: 'Night’s falling over the meadow. Catch as many fireflies as you can!',
};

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
