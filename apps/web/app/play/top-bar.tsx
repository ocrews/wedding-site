'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ReportProblem } from '../_guest/report-problem';

const EMOTES = [
  ['wave', '👋'],
  ['dance', '💃'],
  ['cheer', '🎉'],
  ['heart', '❤️'],
] as const;
export type EmoteKind = (typeof EMOTES)[number][0];

const pill = 'rounded-full bg-surface/90 px-4 py-2 text-sm';
const icon =
  'flex h-10 w-10 items-center justify-center rounded-full bg-surface/90 text-lg active:bg-accent';

/** Back / switch / report on the left; emotes, backpack and sound on the right. */
const dropFocus = (e: React.PointerEvent) =>
  (e.target as HTMLElement).closest<HTMLElement>('button, a')?.blur();

export function TopBar({
  onExit,
  report,
  sound,
  onToggleSound,
  onEmote,
  onBackpack,
}: {
  onExit: (() => void) | undefined;
  /** Problem reports (guests only): extra context to attach. */
  report: (() => Record<string, unknown>) | null;
  sound: boolean;
  onToggleSound: () => void;
  onEmote: (kind: EmoteKind) => void;
  onBackpack: () => void;
}) {
  const [emotes, setEmotes] = useState(false);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
      {/* Tapped buttons give up focus, so Space/Enter (talk, play) can't re-press them —
          that's what kept switching the music off. Keyboard users keep focus as usual. */}
      <span className="pointer-events-auto flex flex-wrap gap-2" onPointerUp={dropFocus}>
        <Link href="/" className={pill}>
          ← <span className="hidden sm:inline">Back to </span>site
        </Link>
        {onExit && (
          <button className={pill} onClick={onExit}>
            Switch<span className="hidden sm:inline"> player</span>
          </button>
        )}
        {report && <ReportProblem defaultCategory="game" extraContext={report} />}
      </span>
      <span className="pointer-events-auto relative flex gap-2" onPointerUp={dropFocus}>
        <button aria-label="Emotes" className={icon} onClick={() => setEmotes((e) => !e)}>
          😀
        </button>
        <button aria-label="Backpack" className={icon} onClick={onBackpack}>
          🎒
        </button>
        <button
          aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
          aria-pressed={sound}
          className={icon}
          onClick={onToggleSound}
        >
          {sound ? '🔊' : '🔇'}
        </button>
        {emotes && (
          <span className="absolute right-0 top-12 flex gap-1 rounded-full bg-surface/95 p-1 shadow-lg">
            {EMOTES.map(([k, glyph]) => (
              <button
                key={k}
                aria-label={k}
                className="h-9 w-9 rounded-full text-lg hover:bg-accent/30"
                onClick={() => {
                  onEmote(k);
                  setEmotes(false);
                }}
              >
                {glyph}
              </button>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}
