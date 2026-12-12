'use client';

import { useEffect } from 'react';
import type { UnlockId } from '@wedding/schema/game';
import { TOASTS } from '../script';

// Shared overlay pieces: the modal frame, toasts, button styles.

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-3">
      <div
        role="dialog"
        aria-label={title}
        className={`flex max-h-[92dvh] w-full ${wide ? 'max-w-2xl' : 'max-w-md'} flex-col rounded-2xl border-4 border-accent bg-surface p-4 text-left shadow-2xl`}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl">{title}</h2>
          <button aria-label="Close" className="px-2 text-xl text-muted" onClick={onClose}>
            ✕
          </button>
        </div>
        {/* Room for the scrollbar so it never covers right-aligned values. */}
        <div className="mt-2 overflow-y-auto pr-3 [scrollbar-gutter:stable]">{children}</div>
      </div>
    </div>
  );
}

export const btn = 'rounded-full border border-accent px-4 py-1.5 text-sm';
export const solid = 'rounded-full bg-accent px-4 py-1.5 text-sm text-surface disabled:opacity-50';

// toasts

export interface Toast {
  id: number;
  text: string;
}

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-44 z-30 flex flex-col items-center gap-2 px-3 [@media(pointer:fine)]:bottom-14"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="rounded-full border-2 border-accent bg-surface/95 px-4 py-2 text-sm shadow-lg"
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export const unlockText = (id: UnlockId | null | undefined) => (id ? TOASTS.unlocked(id) : null);
