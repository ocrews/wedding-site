'use client';

import type { PointerEvent } from 'react';

const pad =
  'flex h-14 w-14 select-none items-center justify-center rounded-xl bg-surface/80 text-xl text-text active:bg-accent active:text-surface';

/** On-screen D-pad + A button (hidden when there's a mouse). */
export function TouchControls({
  setDir,
  onA,
}: {
  setDir: (dx: number, dy: number) => void;
  onA: () => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 [@media(pointer:fine)]:hidden">
      <DPad setDir={setDir} />
      <button
        aria-label="Talk"
        className="mb-6 flex h-20 w-20 select-none items-center justify-center rounded-full border-4 border-accent bg-surface/90 font-display text-2xl text-accent active:bg-accent active:text-surface"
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
  const btn = (label: string, glyph: string, dx: number, dy: number) => (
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
      {glyph}
    </button>
  );
  return (
    <div className="grid grid-cols-3 gap-1">
      <span />
      {btn('Up', '▲', 0, -1)}
      <span />
      {btn('Left', '◀', -1, 0)}
      <span />
      {btn('Right', '▶', 1, 0)}
      <span />
      {btn('Down', '▼', 0, 1)}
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
