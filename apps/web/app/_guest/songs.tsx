'use client';

import { useEffect, useState } from 'react';
import { card } from './sections';

interface SharedSong {
  key: string;
  title: string;
  artist: string;
  votes: number;
  mine: boolean;
  voted: boolean;
}
interface SongsView {
  songs: SharedSong[];
  waiting: { title: string; artist: string }[];
}

/**
 * Shared DJ requests: approved songs from every household, most-wanted first. Upvote what you
 * want to hear (one vote per household); your own requests already count.
 */
export function Songs() {
  const [view, setView] = useState<SongsView | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/guest/songs', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<SongsView>) : Promise.reject(new Error())))
      .then((v) => live && setView(v))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const vote = async (s: SharedSong) => {
    setBusy(s.key);
    try {
      const r = await fetch('/api/guest/songs/vote', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: s.key, on: !s.voted }),
      });
      if (r.ok) setView((await r.json()) as SongsView);
    } finally {
      setBusy(null);
    }
  };

  if (error) return <p className="text-center text-muted">The request list failed to arrive.</p>;
  if (!view) return <p className="text-center text-muted">Fetching the requests…</p>;

  return (
    <div className="grid gap-6 md:grid-cols-[1.5fr_1fr]">
      <div className={card}>
        <h3 className="font-display text-2xl">Coming up on the bandstand</h3>
        {view.songs.length === 0 ? (
          <p className="mt-2 text-muted">No requests yet. Be the first to ring in!</p>
        ) : (
          <ol className="mt-3 flex flex-col divide-y divide-line">
            {view.songs.map((s, n) => (
              <li key={s.key} className="flex items-center gap-3 py-2.5">
                <span className="w-6 shrink-0 text-right font-accent text-sm text-muted">
                  {n + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{s.title}</span>
                  <span className="block truncate text-sm text-muted">{s.artist}</span>
                </span>
                {s.mine ? (
                  <span className="shrink-0 rounded-full bg-moss/20 px-3 py-1.5 text-xs text-moss">
                    Yours · {s.votes}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy === s.key}
                    aria-pressed={s.voted}
                    aria-label={`${s.voted ? 'Remove your vote for' : 'Vote for'} ${s.title}`}
                    onClick={() => void vote(s)}
                    className={`flex min-h-11 min-w-16 shrink-0 items-center justify-center gap-1 rounded-full border px-3 text-sm font-bold transition ${
                      s.voted
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-line text-text hover:border-accent'
                    }`}
                  >
                    <span aria-hidden>▲</span> {s.votes}
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className={`${card} flex flex-col gap-3`}>
        <h3 className="font-display text-2xl">Your requests</h3>
        {view.waiting.length > 0 ? (
          <>
            <ul className="flex flex-col gap-1 text-sm">
              {view.waiting.map((w) => (
                <li key={`${w.title}|${w.artist}`}>
                  {w.title} <span className="text-muted">· {w.artist}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">
              Awaiting the couple’s approval before others see them.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">Add tunes with your reply; they’ll appear here.</p>
        )}
        <a
          href="#rsvp"
          className="mt-auto self-start rounded-full bg-accent px-4 py-2 text-sm font-bold text-on-accent"
        >
          Ring in a request
        </a>
      </div>
    </div>
  );
}
