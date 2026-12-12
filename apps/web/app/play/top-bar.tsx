'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Glyph } from '../_guest/ornaments';
import { ReportProblem } from '../_guest/report-problem';

const EMOTES = [
  ['wave', '👋'],
  ['dance', '💃'],
  ['cheer', '🎉'],
  ['heart', '❤️'],
] as const;
export type EmoteKind = (typeof EMOTES)[number][0];

// Gazette-style controls: framed plates and brass-rimmed knobs (no emoji).
const pill =
  'border-[1.5px] border-accent bg-[#132017]/95 px-3.5 py-2 [font-family:'Old_Standard_TT',Georgia,serif] text-xs font-bold uppercase tracking-[0.12em] text-text shadow-[2px_3px_0_rgba(0,0,0,.5)] outline outline-1 -outline-offset-[5px] outline-accent/50';
const icon =
  'flex h-11 w-11 items-center justify-center rounded-full border-[2.5px] border-[#c9a95e] bg-[radial-gradient(circle_at_35%_30%,#2a3b2e,#0f1812_70%)] text-accent shadow-[0_0_0_2px_#3b2f15,2px_3px_0_rgba(0,0,0,.55)] active:translate-y-px';

/** Engraved icons for the knobs: a theatre mask (emotes) and a satchel (backpack). */
function KnobIcon({ name }: { name: 'mask' | 'satchel' }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {name === 'mask' ? (
          <>
            <path d="M4 5h16v6c0 5-4 8-8 8s-8-3-8-8z" />
            <path d="M8 10q1.2-1.4 2.4 0M13.6 10q1.2-1.4 2.4 0M8.5 14q3.5 3 7 0" />
          </>
        ) : (
          <>
            <path d="M5 9h14l-1 11H6z" />
            <path d="M9 9V7a3 3 0 0 1 6 0v2M5 13h14" />
          </>
        )}
      </g>
      {name === 'satchel' && <rect x="10.5" y="12" width="3" height="3" fill="currentColor" />}
    </svg>
  );
}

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
        {report && <ReportProblem defaultCategory="game" extraContext={report} plate />}
      </span>
      <span className="pointer-events-auto relative flex gap-2" onPointerUp={dropFocus}>
        <button aria-label="Emotes" className={icon} onClick={() => setEmotes((e) => !e)}>
          <KnobIcon name="mask" />
        </button>
        <button aria-label="Backpack" className={icon} onClick={onBackpack}>
          <KnobIcon name="satchel" />
        </button>
        <button
          aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
          aria-pressed={sound}
          className={icon}
          onClick={onToggleSound}
        >
          <Glyph name={sound ? 'sound' : 'mute'} className="size-6" />
        </button>
        {emotes && (
          <span className="absolute right-0 top-14 flex gap-1 border-[1.5px] border-accent bg-[#132017]/95 p-1 shadow-[2px_3px_0_rgba(0,0,0,.5)]">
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
