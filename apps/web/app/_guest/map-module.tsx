'use client';

import { useState } from 'react';
import type { ContentItem } from './types';

/**
 * Illustrated map of the grounds: a generic drawing (no real geography or coordinates) with pins
 * that admin places by % across/down. Tapping a pin or its legend entry shows its note.
 */
const KIND_COLOR: Record<string, string> = {
  tent: 'var(--wd-color-accent)',
  ceremony: 'var(--wd-color-accent-2)',
  parking: 'var(--wd-color-accent-3)',
  food: 'var(--wd-color-accent)',
  bar: 'var(--wd-color-accent-3)',
  restroom: 'var(--wd-color-text-muted)',
  games: 'var(--wd-color-accent-2)',
  other: 'var(--wd-color-text)',
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? Math.min(100, Math.max(0, v)) : 50);

export function MapModule({ items }: { items: ContentItem[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const sel = items.find((i) => i.id === picked);

  return (
    <div className="grid items-start gap-8 md:grid-cols-[1fr_1.6fr]">
      <div className="flex flex-col gap-4 text-left">
        <p className="text-muted">Tap a spot to learn what goes on there.</p>
        <ul className="flex flex-col gap-1">
          {items.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                aria-pressed={picked === i.id}
                onClick={() => setPicked(picked === i.id ? null : i.id)}
                className={`flex w-full items-center gap-3 rounded-card px-3 py-2.5 text-left transition hover:bg-surface ${
                  picked === i.id ? 'bg-surface font-bold' : ''
                }`}
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: KIND_COLOR[str(i.body.kind)] }}
                />
                {str(i.body.label)}
              </button>
            </li>
          ))}
        </ul>
        {sel && str(sel.body.note) && (
          <p
            role="status"
            className="whitespace-pre-line rounded-card border-theme bg-surface p-4 text-sm"
          >
            <span className="font-bold">{str(sel.body.label)}: </span>
            {str(sel.body.note)}
          </p>
        )}
      </div>
      <div className="relative overflow-hidden rounded-card border-theme bg-surface">
        <Grounds />
        {items.map((i) => (
          <button
            key={i.id}
            type="button"
            aria-label={str(i.body.label)}
            onClick={() => setPicked(picked === i.id ? null : i.id)}
            className="absolute -translate-x-1/2 -translate-y-full p-1"
            style={{ left: `${num(i.body.x)}%`, top: `${num(i.body.y)}%` }}
          >
            <svg aria-hidden viewBox="0 0 24 32" className="h-9 w-7 drop-shadow">
              <path
                d="M12 31C12 31 2 19 2 12a10 10 0 0 1 20 0c0 7-10 19-10 19Z"
                fill={KIND_COLOR[str(i.body.kind)]}
                stroke="var(--wd-color-bg)"
                strokeWidth={picked === i.id ? 3 : 1.5}
              />
              <circle cx="12" cy="12" r="4" fill="var(--wd-color-bg)" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A made-up, storybook layout: meadow, trees, a pond, winding paths. */
function Grounds() {
  const trees = [
    [8, 12],
    [16, 8],
    [88, 10],
    [94, 22],
    [6, 58],
    [92, 70],
    [70, 90],
    [30, 92],
  ];
  return (
    <svg aria-hidden viewBox="0 0 100 75" className="block w-full">
      <rect width="100" height="75" fill="var(--wd-color-surface)" />
      <path
        d="M-2 60 C20 50 30 64 50 52 S80 30 102 40"
        fill="none"
        stroke="var(--wd-color-bg)"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M40 -2 C42 15 30 25 36 38 S60 60 56 77"
        fill="none"
        stroke="var(--wd-color-bg)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="0.1 3.2"
        opacity="0.9"
      />
      <ellipse cx="78" cy="56" rx="10" ry="5" fill="var(--wd-color-accent-2)" opacity="0.25" />
      {trees.map(([x, y]) => (
        <g key={`${x}-${y}`} opacity="0.75">
          <circle cx={x} cy={y} r="3.6" fill="var(--wd-color-accent-2)" opacity="0.55" />
          <circle cx={x! - 1} cy={y! - 1} r="2" fill="var(--wd-color-accent-2)" opacity="0.5" />
        </g>
      ))}
    </svg>
  );
}
