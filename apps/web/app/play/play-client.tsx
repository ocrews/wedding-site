'use client';

import Link from 'next/link';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { ContentSection } from '../_guest/types';
import { type Page, pagesFor } from './dialog';

// Hosts the Phaser game (loaded on demand) plus DOM overlays: dialog box and touch controls.
type Controls = { dx: number; dy: number; action: boolean; locked: boolean };
type NpcLite = { id: string; name: string; topic: string };

export function PlayClient({
  greeting,
  sections,
}: {
  greeting: string;
  sections: ContentSection[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls>({ dx: 0, dy: 0, action: false, locked: false });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState<NpcLite | null>(null);
  const [dialog, setDialog] = useState<{ npc: NpcLite; pages: Page[]; i: number } | null>(null);
  const ctx = useRef({ greeting, sections });

  const openDialog = useCallback((npc: NpcLite) => {
    controls.current.locked = true;
    setDialog({
      npc,
      pages: pagesFor(npc.topic, ctx.current.sections, ctx.current.greeting),
      i: 0,
    });
  }, []);

  const close = useCallback(() => {
    setDialog(null);
    // Release on the next frame so the key that closed the dialog doesn't reopen it.
    setTimeout(() => (controls.current.locked = false), 150);
  }, []);

  useEffect(() => {
    let handle: { destroy(): void } | undefined;
    let cancelled = false;
    import('@wedding/game')
      .then(({ startGame }) => {
        if (cancelled || !host.current) return;
        handle = startGame(host.current, {
          controls: controls.current,
          onTalk: (n) => openDialog(n),
          onHint: (n) => setHint(n),
        });
        setLoading(false);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      handle?.destroy();
    };
  }, [openDialog]);

  // Keyboard for the dialog: Space/Enter/E = next, Escape = close.
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (['Space', 'Enter', 'KeyE'].includes(e.code)) {
        e.preventDefault();
        setDialog((d) => (d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : (close(), null)));
      } else if (e.code === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, close]);

  const setDir = useCallback((dx: number, dy: number) => {
    controls.current.dx = dx;
    controls.current.dy = dy;
  }, []);
  const pressA = useCallback(() => {
    controls.current.action = true;
  }, []);
  const page = dialog?.pages[dialog.i];

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-bg">
      <div ref={host} className="absolute inset-0" aria-label="Game" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3">
        <Link href="/" className="pointer-events-auto rounded-full bg-surface/90 px-4 py-2 text-sm">
          ← Back to site
        </Link>
        {hint && !dialog && (
          <span className="rounded-full bg-surface/90 px-3 py-1 text-xs text-accent">
            Talk to {hint.name}
          </span>
        )}
      </div>

      {(loading || failed) && (
        <div className="absolute inset-0 flex items-center justify-center text-muted">
          {failed
            ? 'The game couldn’t load. The rest of the site works without it.'
            : 'Lighting the lanterns…'}
        </div>
      )}

      {/* Touch controls (hidden on devices with a fine pointer, e.g. a mouse) */}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 [@media(pointer:fine)]:hidden">
        <DPad setDir={setDir} />
        <button
          aria-label="Talk"
          className="mb-6 flex h-20 w-20 select-none items-center justify-center rounded-full border-4 border-accent bg-surface/90 font-display text-2xl text-accent active:bg-accent active:text-surface"
          onPointerDown={(e) => {
            e.preventDefault();
            if (dialog)
              setDialog((d) =>
                d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : (close(), null),
              );
            else pressA();
          }}
        >
          A
        </button>
      </div>

      {dialog && page && (
        <div
          role="dialog"
          aria-label={dialog.npc.name}
          className="absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl sm:bottom-6"
        >
          <div className="text-xs uppercase tracking-widest text-accent">{dialog.npc.name}</div>
          {page.title && <div className="mt-1 font-display text-xl">{page.title}</div>}
          <div className="mt-1 max-h-48 overflow-y-auto">
            {page.lines.map((l, i) => (
              <p key={i} className="whitespace-pre-line text-sm leading-relaxed">
                {l}
              </p>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            {page.link ? (
              <Link
                href={page.link.href}
                className="rounded-full border border-accent px-3 py-1 text-sm"
              >
                {page.link.label}
              </Link>
            ) : (
              <span className="text-xs text-muted">
                {dialog.i + 1}/{dialog.pages.length}
              </span>
            )}
            <div className="flex gap-2">
              <button className="rounded-full px-3 py-1 text-sm text-muted" onClick={close}>
                Close
              </button>
              {dialog.i < dialog.pages.length - 1 && (
                <button
                  className="rounded-full bg-accent px-4 py-1 text-sm text-surface"
                  onClick={() => setDialog({ ...dialog, i: dialog.i + 1 })}
                >
                  Next ▸
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const pad =
  'flex h-14 w-14 select-none items-center justify-center rounded-xl bg-surface/80 text-xl text-text active:bg-accent active:text-surface';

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
