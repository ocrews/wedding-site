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
import { useState } from 'react';
import { Modal } from './modal';

/** A tiny pixel garden gnome (the same one hidden around the grounds). */
function GnomeIcon({ found }: { found: boolean }) {
  const px: [number, number, number, number, string][] = [
    [3, 0, 2, 1, '#c95a3e'],
    [2, 1, 4, 2, '#c95a3e'],
    [2, 3, 4, 1, '#f0c79a'],
    [1, 4, 6, 2, '#f6efdf'],
    [2, 6, 4, 2, '#3f8fc9'],
    [2, 8, 1, 1, '#4f311a'],
    [5, 8, 1, 1, '#4f311a'],
  ];
  return (
    <svg
      viewBox="0 0 8 9"
      width="22"
      height="25"
      aria-hidden="true"
      style={{
        shapeRendering: 'crispEdges',
        opacity: found ? 1 : 0.18,
        filter: found ? undefined : 'grayscale(1)',
      }}
    >
      {px.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={c} />
      ))}
    </svg>
  );
}

/** Badge art: a paw for the dog, a cheese wedge for the cat. */
function BadgeIcon({ id, earned }: { id: string; earned: boolean }) {
  const ring = earned ? 'var(--wd-color-accent)' : 'currentColor';
  return (
    <svg
      viewBox="0 0 24 24"
      width="28"
      height="28"
      aria-hidden="true"
      style={{ opacity: earned ? 1 : 0.3 }}
    >
      <circle cx="12" cy="12" r="10.5" fill="none" stroke={ring} strokeWidth="1.6" />
      {id === 'goodboy' ? (
        <g fill={earned ? '#e8b84a' : 'currentColor'}>
          <ellipse cx="12" cy="14.5" rx="3.6" ry="3" />
          <circle cx="8" cy="10.5" r="1.6" />
          <circle cx="10.6" cy="8.2" r="1.6" />
          <circle cx="13.4" cy="8.2" r="1.6" />
          <circle cx="16" cy="10.5" r="1.6" />
        </g>
      ) : (
        <g>
          <path d="M5.5 15.5 L17.5 8.5 L18.5 15.5 Z" fill={earned ? '#f6d84e' : 'currentColor'} />
          <circle cx="12" cy="13.6" r="1" fill="#00000055" />
          <circle cx="15.6" cy="13.2" r=".8" fill="#00000055" />
        </g>
      )}
    </svg>
  );
}

// backpack

const SNACK_ICON: Record<string, string> = {
  fish: '🐟 Fish',
  carrot: '🥕 Carrot',
  cupcake: '🧁 Cupcake',
};

export function Backpack({
  progress,
  snacks = [],
  onClose,
  onChangeLook,
}: {
  progress: GameProgress | null;
  /** Snacks picked up for the cat (they stay in the bag). */
  snacks?: readonly string[];
  onClose: () => void;
  /** Opens the character creator for this player (outfit, hair, items). */
  onChangeLook?: (() => void) | undefined;
}) {
  // what a tapped (or hovered) gnome/badge says; touch screens can't hover, so taps show it here
  const [info, setInfo] = useState<string | null>(null);
  const [gnomeInfo, setGnomeInfo] = useState<string | null>(null);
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
      {onChangeLook && (
        <button
          type="button"
          onClick={onChangeLook}
          className="mb-4 w-full rounded-xl border border-accent/50 px-4 py-3 text-sm font-semibold"
        >
          Change your look &amp; outfit
        </button>
      )}
      <h3 className="text-xs uppercase tracking-widest text-muted">
        Gnomes · {progress.gnomes.length}/{GNOME_IDS.length}
      </h3>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {GNOME_IDS.map((g, i) => {
          const found = progress.gnomes.includes(g);
          const text = found
            ? `Gnome ${i + 1}: found!`
            : `Gnome ${i + 1}: still hiding somewhere on the grounds`;
          return (
            <button
              type="button"
              key={g}
              title={text}
              aria-label={text}
              onClick={() => setGnomeInfo(text)}
              onMouseEnter={() => setGnomeInfo(text)}
              className={`flex h-11 items-center justify-center rounded-lg ${found ? 'bg-accent/20' : 'bg-bg/50'}`}
            >
              <GnomeIcon found={found} />
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-1 min-h-5 text-xs text-muted">
        {gnomeInfo ?? 'Tap a gnome to see if it’s found.'}
      </p>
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
      {(snacks.length > 0 || progress.quests.cheese === 2) && (
        <>
          <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">In your bag</h3>
          <p className="mt-1 text-sm">
            {[
              ...snacks.map((f) => SNACK_ICON[f] ?? f),
              ...(progress.quests.cheese === 2 ? ['🧀 Cheese'] : []),
            ].join(' · ')}
          </p>
        </>
      )}
      <h3 className="mt-4 text-xs uppercase tracking-widest text-muted">Badges</h3>
      <div className="mt-1 flex flex-wrap gap-2">
        {BADGE_IDS.map((b) => {
          const earned = (progress.quests[BADGES[b].quest] ?? 0) >= 3;
          const text = earned
            ? `${BADGES[b].name}: ${BADGES[b].how}. Earned!`
            : `Locked: ${BADGES[b].how}`;
          return (
            <button
              type="button"
              key={b}
              title={text}
              aria-label={text}
              onClick={() => setInfo(text)}
              onMouseEnter={() => setInfo(text)}
              className={`flex min-h-11 items-center gap-2 rounded-xl px-3 py-1 text-sm ${earned ? 'bg-accent/20' : 'bg-bg/50 text-muted'}`}
            >
              <BadgeIcon id={b} earned={earned} />
              {earned ? BADGES[b].name : '???'}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-2 min-h-5 text-xs text-muted">
        {info ?? 'Tap a badge to see how to earn it.'}
      </p>
    </Modal>
  );
}
