'use client';

import { useEffect, useState } from 'react';
import { ContentAdmin } from './content-admin';
import { GameAdmin } from './game-admin';
import { GuestAdmin } from './guest-admin';
import { PhotosAdmin } from './photos-admin';
import { SiteAdmin } from './site-admin';
import { StoryAdmin } from './story-admin';
import { TicketsAdmin } from './tickets-admin';

const TABS = [
  { key: 'guests', label: 'Guests' },
  { key: 'content', label: 'Page' },
  { key: 'site', label: 'Site & songs' },
  { key: 'story', label: 'Story' },
  { key: 'photos', label: 'Photos' },
  { key: 'game', label: 'Game' },
  { key: 'tickets', label: 'Tickets' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export function AdminTabs() {
  const [tab, setTab] = useState<Tab>('guests');
  const [refresh, setRefresh] = useState(0);
  const [badges, setBadges] = useState<Partial<Record<Tab, number>>>({});

  // Counts for the tab badges: messages, songs and photos waiting for approval, open tickets.
  useEffect(() => {
    let alive = true;
    const get = (url: string) =>
      fetch(url, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    Promise.all([
      get('/api/admin/game'),
      get('/api/admin/tickets'),
      get('/api/admin/songs'),
      get('/api/admin/photos'),
    ]).then(([g, t, s, p]) => {
      if (!alive) return;
      const pending = (list: unknown) =>
        ((list ?? []) as { status: string }[]).filter((x) => x.status === 'pending').length;
      setBadges({
        game: g?.pendingMessages ?? 0,
        tickets: t?.open ?? 0,
        site: pending(s?.songs),
        photos: pending(p?.photos),
      });
    });
    return () => {
      alive = false;
    };
  }, [tab, refresh]);

  // Queues tell us when a message or ticket changed, so the badges stay current.
  useEffect(() => {
    const bump = () => setRefresh((n) => n + 1);
    window.addEventListener('admin:counts', bump);
    return () => window.removeEventListener('admin:counts', bump);
  }, []);

  return (
    <div className="flex w-full flex-col gap-6">
      <div role="tablist" className="flex flex-wrap justify-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`relative rounded-full px-5 py-2 text-sm ${tab === t.key ? 'bg-accent text-surface' : 'border border-line text-muted'}`}
          >
            {t.label}
            {(badges[t.key] ?? 0) > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-rave px-1.5 text-xs text-surface">
                {badges[t.key]}
              </span>
            )}
          </button>
        ))}
      </div>
      {tab === 'guests' ? (
        <GuestAdmin />
      ) : tab === 'content' ? (
        <ContentAdmin />
      ) : tab === 'photos' ? (
        <PhotosAdmin />
      ) : tab === 'site' ? (
        <SiteAdmin />
      ) : tab === 'story' ? (
        <StoryAdmin />
      ) : tab === 'game' ? (
        <GameAdmin />
      ) : (
        <TicketsAdmin />
      )}
    </div>
  );
}
