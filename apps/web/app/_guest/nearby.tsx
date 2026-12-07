'use client';

import { useState } from 'react';
import { button, card, ext } from './sections';
import type { ContentItem } from './types';

const LABEL: Record<string, string> = {
  eat: 'Eat',
  drink: 'Drink',
  coffee: 'Coffee',
  outdoors: 'Outdoors',
  see: 'See',
  shop: 'Shop',
  other: 'Other',
};
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Things to do nearby, filterable by category. Each card links out to the place. */
export function Nearby({ items }: { items: ContentItem[] }) {
  const cats = [...new Set(items.map((i) => str(i.body.category)))];
  const [cat, setCat] = useState<string | null>(null);
  const shown = cat ? items.filter((i) => i.body.category === cat) : items;

  return (
    <div className="flex flex-col gap-5">
      {cats.length > 1 && (
        <div
          role="group"
          aria-label="Filter by kind"
          className="flex flex-wrap justify-center gap-2"
        >
          {[null, ...cats].map((c) => (
            <button
              key={c ?? 'all'}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
              className={`rounded-full border px-4 py-2 text-sm transition ${
                cat === c
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line text-muted hover:text-text'
              }`}
            >
              {c ? (LABEL[c] ?? c) : 'All'}
            </button>
          ))}
        </div>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((i) => (
          <li key={i.id} className={`${card} flex flex-col gap-1`}>
            <span className="text-xs font-bold uppercase tracking-widest text-moss">
              {LABEL[str(i.body.category)] ?? ''}
              {str(i.body.distance) && (
                <span className="font-normal normal-case tracking-normal text-muted">
                  {' '}
                  · {str(i.body.distance)}
                </span>
              )}
            </span>
            <span className="font-display text-2xl">{str(i.body.name)}</span>
            {str(i.body.note) && <p className="text-sm text-muted">{str(i.body.note)}</p>}
            <a className={`${button} mt-auto self-start`} href={str(i.body.url)} {...ext}>
              Open ↗<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
