'use client';

import { useState } from 'react';
import { ContentAdmin } from './content-admin';
import { GameAdmin } from './game-admin';
import { GuestAdmin } from './guest-admin';

const TABS = [
  { key: 'guests', label: 'Guests' },
  { key: 'content', label: 'Content' },
  { key: 'game', label: 'Game' },
] as const;

export function AdminTabs() {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('guests');
  return (
    <div className="flex w-full flex-col gap-6">
      <div role="tablist" className="flex justify-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-5 py-2 text-sm ${tab === t.key ? 'bg-accent text-surface' : 'border border-line text-muted'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'guests' ? <GuestAdmin /> : tab === 'content' ? <ContentAdmin /> : <GameAdmin />}
    </div>
  );
}
