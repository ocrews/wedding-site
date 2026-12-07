'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import type { Page } from './dialog';
import type { NpcLite } from './types';

export interface DialogState {
  npc: NpcLite;
  pages: Page[];
  i: number;
}

/** Advance to the next page, or close after the last one. */
export const advance = (d: DialogState | null): DialogState | null =>
  d && d.i < d.pages.length - 1 ? { ...d, i: d.i + 1 } : null;

/** The speech box at the bottom: pages, a link, or action buttons. Space/Enter/E = next. */
export function DialogBox({
  dialog,
  setDialog,
}: {
  dialog: DialogState;
  setDialog: (d: DialogState | null) => void;
}) {
  const page = dialog.pages[dialog.i];
  const last = dialog.i >= dialog.pages.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['Space', 'Enter', 'KeyE'].includes(e.code) && !page?.actions) {
        e.preventDefault();
        setDialog(advance(dialog));
      } else if (e.code === 'Escape') setDialog(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, page, setDialog]);

  if (!page) return null;
  return (
    <div
      role="dialog"
      aria-label={dialog.npc.name}
      className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-xl rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl sm:bottom-6"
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
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {page.actions ? (
          <span className="flex flex-wrap gap-2">
            {page.actions.map((a, ai) => (
              <button
                key={a.label}
                className={
                  ai === 0
                    ? 'rounded-full bg-accent px-4 py-1 text-sm text-surface'
                    : 'rounded-full border border-accent px-3 py-1 text-sm'
                }
                onClick={() => {
                  a.run();
                  setDialog(a.keepOpen && !last ? { ...dialog, i: dialog.i + 1 } : null);
                }}
              >
                {a.label}
              </button>
            ))}
          </span>
        ) : page.link ? (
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
          <button
            className="rounded-full px-3 py-1 text-sm text-muted"
            onClick={() => setDialog(null)}
          >
            Close
          </button>
          {!last && !page.actions && (
            <button
              className="rounded-full bg-accent px-4 py-1 text-sm text-surface"
              onClick={() => setDialog(advance(dialog))}
            >
              Next ▸
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
