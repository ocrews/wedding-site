'use client';

import type { PointerEvent } from 'react';

const pad =
  'flex h-14 w-14 select-none items-center justify-center border-[1.5px] border-accent bg-[#132017]/90 text-accent shadow-[2px_3px_0_rgba(0,0,0,.5)] active:bg-accent active:text-[#132017]';

/** An engraved triangle pointing the way (rotated per key). */
const Arrow = ({ turn }: { turn: number }) => (
  <svg
    aria-hidden
    viewBox="0 0 20 20"
    className="size-4"
    style={{ transform: `rotate(${turn}deg)` }}
  >
    <path d="M10 4 17 15H3z" fill="currentColor" />
  </svg>
);

/** On-screen D-pad + A button (hidden when there's a mouse). */
export function TouchControls({
  setDir,
  onA,
}: {
  setDir: (dx: number, dy: number) => void;
  onA: () => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] [@media(pointer:fine)]:hidden">
      <DPad setDir={setDir} />
      <button
        aria-label="Talk"
        className="mb-6 flex h-20 w-20 select-none items-center justify-center rounded-full border-[3px] border-[#c9a95e] bg-[radial-gradient(circle_at_35%_30%,#2a3b2e,#0f1812_70%)] font-display text-3xl text-accent shadow-[0_0_0_3px_#3b2f15,3px_4px_0_rgba(0,0,0,.5)] active:translate-y-px"
        onPointerDown={(e) => {
          e.preventDefault();
          onA();
        }}
      >
        A
      </button>
    </div>
  );
}

/** Hold-to-walk arrow pad for touch screens. */
function DPad({ setDir }: { setDir: (dx: number, dy: number) => void }) {
  const btn = (label: string, turn: number, dx: number, dy: number) => (
    <button
      aria-label={label}
      className={pad}
      onPointerDown={(e: PointerEvent) => {
        e.preventDefault();
        (e.target as Element).setPointerCapture?.(e.pointerId);
        setDir(dx, dy);
      }}
      onPointerUp={() => setDir(0, 0)}
      onPointerCancel={() => setDir(0, 0)}
    >
      <Arrow turn={turn} />
    </button>
  );
  return (
    <div className="grid grid-cols-3 gap-1">
      <span />
      {btn('Up', 0, 0, -1)}
      <span />
      {btn('Left', -90, -1, 0)}
      <span />
      {btn('Right', 90, 1, 0)}
      <span />
      {btn('Down', 180, 0, 1)}
      <span />
    </div>
  );
}

/**
 * Big buttons under a minigame (e.g. the dance-off arrows). The row is BUTTON_ROW_PX (104px)
 * tall; the minigame leaves that space free at the bottom of the screen.
 */
export function MinigameButtons({
  buttons,
  onButton,
}: {
  buttons: readonly { id: string; label: string; name: string }[];
  onButton: (id: string, down: boolean) => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-0 flex h-[104px] gap-2 p-3">
      {buttons.map((b) => (
        <button
          key={b.id}
          aria-label={b.name}
          className="flex-1 select-none rounded-2xl border-4 border-accent bg-surface/90 text-4xl font-bold text-accent active:bg-accent active:text-surface"
          onPointerDown={(e) => {
            e.preventDefault();
            onButton(b.id, true);
          }}
          onPointerUp={() => onButton(b.id, false)}
          onPointerCancel={() => onButton(b.id, false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}
