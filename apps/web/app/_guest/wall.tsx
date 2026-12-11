'use client';

import { PortalLink } from './portal-link';
import { useEffect, useState } from 'react';
import { card } from './sections';

interface Note {
  id: string;
  firstName: string;
  message: string;
  mine: boolean;
}

/** Guest wall: congrats messages the couple approved (written from the game). */
export function Wall() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    fetch('/api/guest/wall', { cache: 'no-store' })
      .then((r) =>
        r.ok ? (r.json() as Promise<{ messages: Note[] }>) : Promise.reject(new Error()),
      )
      .then((v) => live && setNotes(v.messages))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <p className="text-center text-muted">The wall didn’t load.</p>
      ) : !notes ? (
        <p className="text-center text-muted">Loading…</p>
      ) : notes.length === 0 ? (
        <p className="text-center text-muted">No messages yet. Leave the first one!</p>
      ) : (
        <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {notes.map((n) => (
            <li key={n.id} className={`${card} mb-4 break-inside-avoid`}>
              <p className="whitespace-pre-line">“{n.message}”</p>
              <p className="mt-2 text-sm text-muted">
                — {n.firstName}
                {n.mine && <span className="text-moss"> (your household)</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
      <PortalLink
        href="/play"
        className="self-center rounded-full border border-accent px-5 py-2.5 text-sm transition hover:bg-accent hover:text-on-accent"
      >
        Leave a message in the game ▶
      </PortalLink>
    </div>
  );
}
