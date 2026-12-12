'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useEffect, useRef, useState } from 'react';
import { type Photo, src, creditOf } from './api';

/**
 * Full-screen photo viewer: one photo as a big polaroid, previous / next (buttons, arrow keys,
 * swipe), Escape or ✕ to close. Used by the photo wall and the game's corkboard.
 */
export function PhotoViewer({
  photos,
  start,
  onClose,
  onDelete,
  base,
}: {
  photos: Photo[];
  start: number;
  onClose: () => void;
  /** Offered on the household's own photos. */
  onDelete?: (p: Photo) => void;
  base?: string;
}) {
  const [i, setI] = useState(start);
  const close = useRef<HTMLButtonElement>(null);
  const swipe = useRef<number | null>(null);
  const n = photos.length;
  const p = photos[Math.min(i, n - 1)];
  const go = (d: number) => setI((x) => (x + d + n) % n);

  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % n);
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [n, onClose]);

  if (!p) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${i + 1} of ${n}`}
      className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 text-text"
      onPointerDown={(e) => (swipe.current = e.clientX)}
      onPointerUp={(e) => {
        if (swipe.current === null) return;
        const dx = e.clientX - swipe.current;
        swipe.current = null;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex h-12 items-center justify-between">
        <span className="text-sm text-muted">
          {i + 1} / {n}
        </span>
        <button
          ref={close}
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="h-11 w-11 rounded-full border border-line text-xl"
        >
          ×
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <figure
          className="m-0 flex max-h-full max-w-3xl flex-col bg-[#fbf7ee] p-3 pb-4 text-[#2a2419] shadow-2xl"
          style={{ transform: 'rotate(-0.6deg)' }}
        >
          {/* Sized from the photo's known shape at once (no small-then-grow), with the small copy
              showing underneath until the full one arrives. */}
          <img
            key={p.id}
            src={src(p, 'full', base)}
            alt={p.caption ?? `Photo from ${creditOf(p)}`}
            width={p.width}
            height={p.height}
            decoding="async"
            className="block max-w-full bg-[#ddd3bd] bg-cover bg-center object-contain"
            style={{
              aspectRatio: `${p.width} / ${p.height}`,
              width: `min(calc(100vw - 3.5rem), 48rem, calc(68dvh * ${p.width / p.height}))`,
              height: 'auto',
              backgroundImage: `url(${src(p, 'thumb', base)})`,
            }}
            draggable={false}
          />
          <figcaption className="mt-3 flex flex-wrap items-end justify-between gap-2">
            <span>
              {p.caption && (
                <span className="block font-hand text-2xl leading-tight">{p.caption}</span>
              )}
              <span className="text-sm text-[#6b6150]">— {creditOf(p)}</span>
            </span>
            {p.mine && p.status === 'pending' && (
              <span className="rounded-full bg-[#0f241b] px-3 py-1 text-xs font-bold text-[#e0b04a]">
                Awaiting approval
              </span>
            )}
            {p.mine && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(p)}
                className="rounded-full border border-[#6b6150] px-3 py-1.5 text-sm text-[#6b6150]"
              >
                Delete my photo
              </button>
            )}
          </figcaption>
        </figure>
      </div>
      {n > 1 && (
        <div className="flex items-center justify-between pt-4">
          <button
            type="button"
            aria-label="Previous photo"
            onClick={() => go(-1)}
            className="h-13 w-13 rounded-full border border-line bg-surface text-2xl"
          >
            ‹
          </button>
          <span className="text-sm text-muted">Swipe for more</span>
          <button
            type="button"
            aria-label="Next photo"
            onClick={() => go(1)}
            className="h-13 w-13 rounded-full border border-line bg-surface text-2xl"
          >
            ›
          </button>
        </div>
      )}
    </div>
  );
}
