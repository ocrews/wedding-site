'use client';

import { useEffect, useState } from 'react';
import type { AvatarLook } from '@wedding/schema/avatar';
import {
  GAME_IDS,
  GAMES,
  type GameId,
  type GameProgress,
  type UnlockId,
} from '@wedding/schema/game';
import { Preview } from '../../_game/character-creator';
import { btn, Modal, solid, unlockText } from './modal';

// leaderboard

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

// minigame result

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
