'use client';

import {
  BADGE_IDS,
  BADGES,
  formatScore,
  GAME_IDS,
  GAMES,
  type GameProgress,
  GNOME_IDS,
  QUEST_IDS,
  QUESTS,
  UNLOCK_IDS,
  UNLOCKS,
} from '@wedding/schema/game';
import { Modal } from './modal';

// backpack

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
              {progress.best[g] != null ? formatScore(g, progress.best[g]) : '—'}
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
      {(progress.quests.cheese ?? 0) >= 1 && (progress.quests.cheese ?? 0) < 3 && (
        <>
          <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">Carrying</h3>
          <p className="mt-1 text-sm">
            🐟 Fish · 🥕 Carrot · 🧁 Cupcake{progress.quests.cheese === 2 ? ' · 🧀 Cheese' : ''}
          </p>
        </>
      )}
      <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">Badges</h3>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {BADGE_IDS.map((b) => (
          <li key={b} className="flex justify-between gap-2">
            <span>
              {(progress.quests[BADGES[b].quest] ?? 0) >= 3 ? `🏅 ${BADGES[b].name}` : '🔒 ???'}
            </span>
            <span className="text-right text-xs text-muted">{BADGES[b].how}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
