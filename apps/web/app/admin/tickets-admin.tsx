'use client';

import { useCallback, useEffect, useState } from 'react';

// Admin → Tickets: "Report a problem" submissions from signed-in guests.

interface Ticket {
  id: string;
  household: string;
  category: string;
  description: string;
  context: Record<string, unknown> | null;
  status: 'open' | 'resolved';
  adminNote: string | null;
  createdAt: string;
}

const CAT: Record<string, string> = {
  site: 'Website',
  rsvp: 'RSVP',
  game: 'Game',
  login: 'Code / sign-in',
  other: 'Other',
};

export function TicketsAdmin({ onCount }: { onCount?: (n: number) => void }) {
  const [data, setData] = useState<{ tickets: Ticket[]; open: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/tickets', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(
        (d: { tickets: Ticket[]; open: number }) => {
          if (!alive) return;
          setData(d);
          onCount?.(d.open);
        },
        (e: unknown) => alive && setError((e as Error).message),
      );
    return () => {
      alive = false;
    };
  }, [tick, onCount]);

  const patch = useCallback(async (id: string, body: object) => {
    const res = await fetch(`/api/admin/tickets/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) setError('That didn’t save.');
    setTick((t) => t + 1);
    window.dispatchEvent(new Event('admin:counts'));
  }, []);

  if (!data) return <p className="text-muted">{error ?? 'Loading…'}</p>;
  return (
    <div className="flex w-full flex-col gap-3 text-left">
      {error && <p className="text-sm text-rave">{error}</p>}
      {data.tickets.length === 0 && <p className="text-muted">No problem reports. 🎉</p>}
      {data.tickets.map((t) => (
        <TicketCard key={t.id} t={t} patch={patch} />
      ))}
    </div>
  );
}

function TicketCard({
  t,
  patch,
}: {
  t: Ticket;
  patch: (id: string, body: object) => Promise<void>;
}) {
  const [note, setNote] = useState(t.adminNote ?? '');
  const ctx = t.context ?? {};
  return (
    <article
      className={`rounded-2xl border bg-surface p-4 ${t.status === 'open' ? 'border-accent' : 'border-line opacity-70'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          <span className="rounded bg-bg px-2 py-0.5 text-accent">
            {CAT[t.category] ?? t.category}
          </span>{' '}
          · {t.household} · {new Date(t.createdAt).toLocaleString()}
        </span>
        <span>{t.status === 'open' ? 'Open' : 'Resolved'}</span>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm">{t.description}</p>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer">Device info</summary>
        <pre className="mt-1 whitespace-pre-wrap break-all">{JSON.stringify(ctx, null, 2)}</pre>
      </details>
      <div className="mt-2 flex flex-col gap-2">
        <textarea
          className="h-16 w-full rounded-lg border border-line bg-bg px-2 py-1 text-sm"
          placeholder="Notes (only you see these)"
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex gap-2 text-xs">
          <button
            className="rounded-full border border-line px-3 py-1"
            onClick={() => patch(t.id, { adminNote: note })}
          >
            Save note
          </button>
          <button
            className="rounded-full bg-accent px-3 py-1 text-surface"
            onClick={() =>
              patch(t.id, { status: t.status === 'open' ? 'resolved' : 'open', adminNote: note })
            }
          >
            {t.status === 'open' ? 'Mark resolved' : 'Reopen'}
          </button>
        </div>
      </div>
    </article>
  );
}
