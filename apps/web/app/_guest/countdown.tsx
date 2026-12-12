'use client';

import { useEffect, useState } from 'react';

const MIN = 60_000;

/** Days / hours / minutes to the ceremony. Ticks every 30 s; nothing renders until mounted. */
export function Countdown({ at }: { at: string }) {
  const target = new Date(at).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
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
      <p className="font-display text-3xl text-accent">Today is the day!</p>
    ) : null;
  }
  const parts = [
    { n: Math.floor(left / (24 * 60 * MIN)), label: 'days' },
    { n: Math.floor(left / (60 * MIN)) % 24, label: 'hours' },
    { n: Math.floor(left / MIN) % 60, label: 'minutes' },
  ];
  return (
    <div
      role="timer"
      aria-label={`${parts[0]!.n} days, ${parts[1]!.n} hours and ${parts[2]!.n} minutes to go`}
      className="flex flex-col items-center gap-2"
    >
      <p aria-hidden className="gz-smallcaps text-xs text-muted">
        Time remaining until the ceremony
      </p>
      <div className="flex justify-center gap-3">
        {parts.map((p) => (
          <div
            key={p.label}
            aria-hidden
            className="min-w-20 rounded-card border-theme bg-surface px-4 py-3 shadow-[inset_0_2px_6px_rgba(0,0,0,.5)]"
          >
            <div className="font-display text-4xl leading-none text-accent [font-variant-numeric:lining-nums_tabular-nums]">
              {String(p.n).padStart(p.label === 'days' ? 1 : 2, '0')}
            </div>
            <div className="gz-smallcaps mt-1 text-xs text-muted">{p.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
