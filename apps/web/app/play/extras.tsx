'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAR_H, CHAR_W, character, emoteIcon } from '@wedding/game/art';
import type { AvatarLook } from '@wedding/schema/avatar';
import {
  GAME_IDS,
  GAMES,
  type GameId,
  type GameProgress,
  GNOME_IDS,
  QUEST_IDS,
  QUESTS,
  UNLOCK_IDS,
  UNLOCKS,
  type UnlockId,
} from '@wedding/schema/game';
import { Preview } from '../_game/character-creator';

// G4 overlays for the game: leaderboard, trivia, photo booth, backpack, toasts.

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-3">
      <div
        role="dialog"
        aria-label={title}
        className={`flex max-h-[92dvh] w-full ${wide ? 'max-w-2xl' : 'max-w-md'} flex-col rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl`}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl">{title}</h2>
          <button aria-label="Close" className="px-2 text-xl text-muted" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="mt-2 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

const btn = 'rounded-full border border-accent px-4 py-1.5 text-sm';
const solid = 'rounded-full bg-accent px-4 py-1.5 text-sm text-surface disabled:opacity-50';

// ------------------------------------------------------------------ toasts

export interface Toast {
  id: number;
  text: string;
}

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-44 z-30 flex flex-col items-center gap-2 px-3 [@media(pointer:fine)]:bottom-14"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="rounded-full border-2 border-accent bg-surface/95 px-4 py-2 text-sm shadow-lg"
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export const unlockText = (id: UnlockId | null | undefined) =>
  id ? `🎁 Unlocked: ${UNLOCKS[id].name}! Wear it from “Change look”.` : null;

// ------------------------------------------------------------------ leaderboard

interface Row {
  firstName: string;
  best: number;
  look: AvatarLook | null;
}

export function Leaderboard({ onClose, start }: { onClose: () => void; start?: GameId }) {
  const [boards, setBoards] = useState<Record<string, Row[]> | null>(null);
  const [tab, setTab] = useState<GameId>(start ?? 'dance');
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch('/api/guest/play/leaderboard', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { boards: Record<string, Row[]> }) => setBoards(d.boards))
      .catch(() => setError(true));
  }, []);
  const rows = boards?.[tab] ?? [];
  return (
    <Modal title="Scoreboard" onClose={onClose}>
      <div role="tablist" className="flex flex-wrap gap-1">
        {GAME_IDS.map((g) => (
          <button
            key={g}
            role="tab"
            aria-selected={tab === g}
            onClick={() => setTab(g)}
            className={`rounded-full px-3 py-1 text-xs ${tab === g ? 'bg-accent text-surface' : 'border border-line text-muted'}`}
          >
            {GAMES[g].name}
          </button>
        ))}
      </div>
      {error && (
        <p className="mt-3 text-sm text-muted">Couldn’t load the scores. Try again soon.</p>
      )}
      {!boards && !error && <p className="mt-3 text-sm text-muted">Loading…</p>}
      {boards && rows.length === 0 && (
        <p className="mt-3 text-sm text-muted">No scores yet. Be the first!</p>
      )}
      <ol className="mt-3 flex flex-col gap-1">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-bg/50 px-3 py-1">
            <span className="w-6 font-display text-lg text-accent">{i + 1}</span>
            <span className="flex h-10 w-7 items-center justify-center overflow-hidden">
              {r.look && <Preview look={r.look} scale={1.4} dirs={['down']} />}
            </span>
            <span className="flex-1">{r.firstName}</span>
            <span className="font-mono text-sm">
              {r.best} {GAMES[tab].unit}
            </span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

// ------------------------------------------------------------------ minigame result

export interface ScoreResult {
  best: number;
  newBest: boolean;
  unlocked: UnlockId | null;
  progress?: GameProgress;
}

export function MinigameResult({
  game,
  score,
  result,
  practice,
  onAgain,
  onBoard,
  onClose,
}: {
  game: GameId;
  score: number;
  result: ScoreResult | null;
  practice: boolean;
  onAgain: () => void;
  onBoard: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={GAMES[game].name} onClose={onClose}>
      <p className="font-display text-4xl">
        {score} <span className="text-lg text-muted">{GAMES[game].unit}</span>
      </p>
      {practice ? (
        <p className="mt-1 text-sm text-muted">Practice round (not saved).</p>
      ) : result ? (
        <p className="mt-1 text-sm">
          {result.newBest ? '🎉 New personal best!' : `Your best: ${result.best}`}
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted">Saving…</p>
      )}
      {result?.unlocked && (
        <p className="mt-2 text-sm text-accent">{unlockText(result.unlocked)}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={solid} onClick={onAgain}>
          Play again
        </button>
        <button className={btn} onClick={onBoard}>
          Scoreboard
        </button>
        <button className="px-3 text-sm text-muted" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ trivia

interface Q {
  id: string;
  prompt: string;
  choices: string[];
}

export function Trivia({
  guestId,
  onClose,
  onResult,
}: {
  guestId: string | null;
  onClose: () => void;
  onResult: (r: ScoreResult) => void;
}) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<
    (ScoreResult & { correct: number; total: number; answers: Record<string, number> }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(guestId ? '/api/guest/play/trivia' : '/api/admin/game/trivia', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { questions: (Q & { enabled?: boolean })[] }) =>
        setQs(d.questions.filter((q) => q.enabled !== false)),
      )
      .catch(() => setError('Couldn’t load the quiz. Try again soon.'));
  }, [guestId]);

  const submit = async (all: Record<string, number>) => {
    if (!guestId) return setResult(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/guest/play/${guestId}/trivia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          answers: Object.entries(all).map(([id, choice]) => ({ id, choice })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? 'That didn’t save.');
      setResult(body);
      onResult(body);
    } catch (e) {
      setError((e as Error).message || 'That didn’t save.');
    } finally {
      setBusy(false);
    }
  };

  const q = qs?.[i];
  return (
    <Modal title="Couple trivia" onClose={onClose}>
      {error && <p className="text-sm text-rave">{error}</p>}
      {!qs && !error && <p className="text-sm text-muted">Shuffling the cards…</p>}
      {qs && qs.length === 0 && (
        <p className="text-sm text-muted">The couple is still writing questions. Come back soon!</p>
      )}
      {qs && q && !result && i < qs.length && (
        <div>
          <p className="text-xs text-muted">
            Question {i + 1} of {qs.length}
            {i === 0 && guestId ? ' · only your first try counts for the scoreboard' : ''}
          </p>
          <p className="mt-1 font-display text-xl">{q.prompt}</p>
          <div className="mt-3 flex flex-col gap-2">
            {q.choices.map((c, ci) => (
              <button
                key={ci}
                disabled={busy}
                className="rounded-xl border border-line px-3 py-2 text-left hover:border-accent"
                onClick={() => {
                  const next = { ...answers, [q.id]: ci };
                  setAnswers(next);
                  if (i + 1 < qs.length) setI(i + 1);
                  else {
                    setI(i + 1);
                    void submit(next);
                  }
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      {qs && !guestId && i >= qs.length && (
        <p className="text-sm text-muted">Preview done. (You know the answers 😉)</p>
      )}
      {result && qs && (
        <div>
          <p className="font-display text-3xl">
            {result.correct} / {result.total}
          </p>
          <p className="text-sm text-muted">Your scoreboard score: {result.best}</p>
          {result.unlocked && (
            <p className="mt-1 text-sm text-accent">{unlockText(result.unlocked)}</p>
          )}
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {qs.map((x) => {
              const right = result.answers[x.id];
              const mine = answers[x.id];
              return (
                <li key={x.id}>
                  <span>{mine === right ? '✓' : '✗'}</span> {x.prompt}
                  <div className="text-xs text-muted">
                    Answer: {right != null ? x.choices[right] : '—'}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ backpack

export function Backpack({
  progress,
  onClose,
}: {
  progress: GameProgress | null;
  onClose: () => void;
}) {
  if (!progress)
    return (
      <Modal title="Backpack" onClose={onClose}>
        <p className="text-sm text-muted">Progress is saved for guests. Have fun exploring!</p>
      </Modal>
    );
  const step = (q: (typeof QUEST_IDS)[number]) => progress.quests[q] ?? 0;
  const QUEST_STATUS = ['Not started', 'Looking for it…', 'Found it! Bring it back', 'Done ✓'];
  return (
    <Modal title="Backpack" onClose={onClose}>
      <h3 className="text-xs uppercase tracking-widest text-muted">
        Gnomes · {progress.gnomes.length}/{GNOME_IDS.length}
      </h3>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {GNOME_IDS.map((g) => (
          <span
            key={g}
            className={`flex h-10 items-center justify-center rounded-lg text-xl ${progress.gnomes.includes(g) ? 'bg-accent/20' : 'bg-bg/50 text-muted'}`}
          >
            {progress.gnomes.includes(g) ? '🧙' : '?'}
          </span>
        ))}
      </div>
      <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">Quests</h3>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {QUEST_IDS.map((q) => (
          <li key={q} className="flex justify-between gap-2">
            <span>{QUESTS[q].name}</span>
            <span className="text-muted">{QUEST_STATUS[step(q)]}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">Best scores</h3>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {GAME_IDS.map((g) => (
          <li key={g} className="flex justify-between">
            <span>{GAMES[g].name}</span>
            <span className="font-mono">
              {progress.best[g] != null ? `${progress.best[g]} ${GAMES[g].unit}` : '—'}
            </span>
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">
        Unlocks · {progress.unlocked.length}/{UNLOCK_IDS.length}
      </h3>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {UNLOCK_IDS.map((u) => (
          <li key={u} className="flex justify-between gap-2">
            <span>{progress.unlocked.includes(u) ? `✓ ${UNLOCKS[u].name}` : '🔒 ???'}</span>
            <span className="text-right text-xs text-muted">{UNLOCKS[u].how}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// ------------------------------------------------------------------ photo booth

const BACKDROPS = {
  tent: 'Tent lights',
  sunset: 'Meadow sunset',
  dance: 'Dance floor',
} as const;
type Backdrop = keyof typeof BACKDROPS;
const POSES = { down: 'Smile', left: 'Left', right: 'Right' } as const;
const STICKERS = { none: 'None', heart: '❤', cheer: '!', wave: '👋', dance: '♪' } as const;

const W = 120;
const H = 90;
const SCALE = 5;

function drawBackdrop(c: CanvasRenderingContext2D, b: Backdrop) {
  if (b === 'sunset') {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f6a35c');
    g.addColorStop(0.55, '#f08fb8');
    g.addColorStop(0.56, '#4a8c3f');
    g.addColorStop(1, '#3a7433');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffe08a';
    c.beginPath();
    c.arc(90, 46, 10, Math.PI, 0);
    c.fill();
  } else if (b === 'dance') {
    const cols = ['#e07fd6', '#45c9b6', '#f6d84e', '#8a55c8'];
    for (let y = 0; y < H; y += 10)
      for (let x = 0; x < W; x += 10) {
        c.fillStyle = cols[(x / 10 + y / 10) % 4]!;
        c.fillRect(x, y, 10, 10);
      }
    c.fillStyle = 'rgba(29,26,36,0.35)';
    c.fillRect(0, 0, W, H);
  } else {
    c.fillStyle = '#1d1a24';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#d2a874';
    c.fillRect(0, 62, W, 28);
    const cols = ['#ffe08a', '#f08fb8', '#45c9b6', '#f6d84e'];
    for (let x = 4; x < W; x += 8) {
      const y = 12 + Math.round(Math.sin(x / 14) * 5);
      c.fillStyle = 'rgba(255,224,138,0.22)';
      c.fillRect(x - 1, y - 1, 4, 4);
      c.fillStyle = cols[Math.floor(x / 8) % 4]!;
      c.fillRect(x, y, 2, 2);
    }
  }
}

export function PhotoBooth({
  look,
  outfit,
  caption,
  onClose,
}: {
  look: AvatarLook;
  outfit?: { wedding: 'suit' | 'dress' } | undefined;
  caption: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<Backdrop>('tent');
  const [pose, setPose] = useState<keyof typeof POSES>('down');
  const [sticker, setSticker] = useState<keyof typeof STICKERS>('heart');

  useEffect(() => {
    const out = ref.current;
    if (!out) return;
    const low = document.createElement('canvas');
    low.width = W;
    low.height = H;
    const c = low.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingEnabled = false;
    drawBackdrop(c, bg);
    const sprite = document.createElement('canvas');
    sprite.width = CHAR_W;
    sprite.height = CHAR_H;
    character(sprite.getContext('2d', { willReadFrequently: true })!, look, pose, 0, outfit);
    c.drawImage(sprite, W / 2 - CHAR_W * 1.5, H - 8 - CHAR_H * 3, CHAR_W * 3, CHAR_H * 3);
    if (sticker !== 'none') {
      const e = document.createElement('canvas');
      e.width = 12;
      e.height = 12;
      emoteIcon(e.getContext('2d', { willReadFrequently: true })!, sticker);
      c.drawImage(e, W / 2 + 14, H - 8 - CHAR_H * 3 + 4, 24, 24);
    }
    const o = out.getContext('2d')!;
    o.imageSmoothingEnabled = false;
    o.fillStyle = '#e8b84a';
    o.fillRect(0, 0, out.width, out.height);
    o.drawImage(low, 16, 16, W * SCALE, H * SCALE);
    o.fillStyle = '#1d1a24';
    o.font = 'bold 26px ui-monospace, Menlo, monospace';
    o.textAlign = 'center';
    o.fillText(caption, out.width / 2, out.height - 22);
  }, [bg, pose, sticker, look, outfit, caption]);

  const save = () => {
    ref.current?.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'party-photo.png', { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file] });
          return;
        } catch {
          /* fall back to download */
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'party-photo.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  const pick = <T extends string>(
    label: string,
    opts: Record<T, string>,
    value: T,
    set: (v: T) => void,
  ) => (
    <div className="flex flex-wrap items-center gap-1">
      <span className="w-20 text-xs uppercase tracking-widest text-muted">{label}</span>
      {(Object.keys(opts) as T[]).map((k) => (
        <button
          key={k}
          onClick={() => set(k)}
          className={`rounded-full px-3 py-1 text-xs ${value === k ? 'bg-accent text-surface' : 'border border-line'}`}
        >
          {opts[k]}
        </button>
      ))}
    </div>
  );

  return (
    <Modal title="Photo booth" onClose={onClose} wide>
      <canvas
        ref={ref}
        width={W * SCALE + 32}
        height={H * SCALE + 72}
        className="mx-auto w-full max-w-[632px] rounded-lg [image-rendering:pixelated]"
        role="img"
        aria-label="Your party photo"
      />
      <div className="mt-3 flex flex-col gap-2">
        {pick('Backdrop', BACKDROPS, bg, setBg)}
        {pick('Pose', POSES, pose, setPose)}
        {pick('Sticker', STICKERS, sticker, setSticker)}
      </div>
      <button className={`${solid} mt-3`} onClick={save}>
        Save photo
      </button>
    </Modal>
  );
}
