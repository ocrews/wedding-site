'use client';

import { useCallback, useEffect, useState } from 'react';

// Admin → Game → Messages: guests' congrats messages. Nothing shows in the game until approved.

interface Message {
  id: string;
  firstName: string;
  household: string;
  message: string;
  status: 'pending' | 'approved' | 'hidden';
  updatedAt: string;
}

export function MessagesAdmin({ onCount }: { onCount?: (n: number) => void }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/game/messages', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(
        (d: { messages: Message[] }) => {
          if (!alive) return;
          setMessages(d.messages);
          onCount?.(d.messages.filter((m) => m.status === 'pending').length);
        },
        (e: unknown) => alive && setError((e as Error).message),
      );
    return () => {
      alive = false;
    };
  }, [tick, onCount]);

  const decide = useCallback(async (id: string, status: 'approved' | 'hidden') => {
    const res = await fetch(`/api/admin/game/messages/${id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) setError('That didn’t save.');
    setTick((t) => t + 1);
    window.dispatchEvent(new Event('admin:counts'));
  }, []);

  if (!messages) return <p className="text-sm text-muted">{error ?? 'Loading messages…'}</p>;
  const pending = messages.filter((m) => m.status === 'pending');
  const rest = messages.filter((m) => m.status !== 'pending');

  const row = (m: Message) => (
    <li key={m.id} className="rounded-xl border border-line p-3">
      <div className="text-xs text-muted">
        {m.firstName} · {m.household}
      </div>
      <p className="mt-1 whitespace-pre-line text-sm">“{m.message}”</p>
      <div className="mt-2 flex items-center gap-2 text-xs">
        {m.status !== 'approved' && (
          <button
            className="rounded-full bg-accent px-3 py-1 text-surface"
            onClick={() => decide(m.id, 'approved')}
          >
            Approve
          </button>
        )}
        {m.status !== 'hidden' && (
          <button
            className="rounded-full border border-line px-3 py-1 text-muted"
            onClick={() => decide(m.id, 'hidden')}
          >
            Hide
          </button>
        )}
        {m.status !== 'pending' && (
          <span className="text-muted">
            {m.status === 'approved' ? 'Showing in the game' : 'Hidden'}
          </span>
        )}
      </div>
    </li>
  );

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-2xl">
        Messages{' '}
        {pending.length > 0 && (
          <span className="ml-1 rounded-full bg-rave px-2 text-sm text-surface">
            {pending.length}
          </span>
        )}
      </h2>
      <p className="text-sm text-muted">
        Guests’ congrats messages. They show up in the game only after you approve them.
      </p>
      {error && <p className="text-sm text-rave">{error}</p>}
      {messages.length === 0 && <p className="mt-2 text-sm text-muted">No messages yet.</p>}
      {pending.length > 0 && <ul className="mt-3 flex flex-col gap-2">{pending.map(row)}</ul>}
      {rest.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted">Reviewed ({rest.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">{rest.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
