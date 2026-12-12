'use client';

import { useEffect, useState } from 'react';

const MIN = 60_000;

/** Days / hours / minutes / seconds to the ceremony, in little inset boxes. Ticks every second. */
export function Countdown({ at }: { at: string }) {
  const target = new Date(at).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  if (now === null || Number.isNaN(target)) return <div className="h-24" aria-hidden />;
  const left = target - now;
  if (left <= 0) {
    // Ceremony day (and the day after): a cheer instead of zeros; later, nothing.
    return left > -2 * 24 * 60 * MIN ? (
      <p className="text-center font-display text-3xl text-accent">Today is the day!</p>
    ) : null;
  }
  const parts = [
    { n: Math.floor(left / (24 * 60 * MIN)), label: 'days' },
    { n: Math.floor(left / (60 * MIN)) % 24, label: 'hours' },
    { n: Math.floor(left / MIN) % 60, label: 'min' },
    { n: Math.floor(left / 1000) % 60, label: 'sec' },
  ];
  return (
    <div className="flex flex-col items-center gap-2">
      {/* The spoken version only updates by the minute, so screen readers aren't flooded. */}
      <p className="sr-only" role="timer">
        {parts[0]!.n} days, {parts[1]!.n} hours and {parts[2]!.n} minutes to go
      </p>
      <p
        aria-hidden
        className="text-center text-xs font-bold uppercase tracking-[0.16em] text-muted"
      >
        Time remaining until the ceremony
      </p>
      <div aria-hidden className="flex justify-center gap-2">
        {parts.map((p) => (
          <div
            key={p.label}
            className="min-w-[3.6rem] border-2 border-text bg-surface px-1.5 py-1.5 text-center shadow-[inset_0_2px_6px_rgba(0,0,0,.5),2px_2px_0_#000]"
          >
            <div className="gz-press font-display text-3xl leading-none text-text [font-variant-numeric:lining-nums_tabular-nums]">
              {String(p.n).padStart(p.label === 'days' ? 1 : 2, '0')}
            </div>
            <div className="mt-1 text-[0.6rem] uppercase tracking-[0.12em] text-muted">
              {p.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
