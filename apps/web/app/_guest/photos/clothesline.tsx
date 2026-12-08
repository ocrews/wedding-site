'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useEffect, useRef, useState } from 'react';
import { loadLine, type Photo, src, tilt } from './api';
import { PhotoViewer } from './viewer';

/** Stand-ins until the couple's first photos are approved: soft scenes, clearly not photos. */
const PLACEHOLDERS = [
  { id: 'p1', label: 'A photo of us, coming soon', sky: '#8fb8de', ground: '#5aa64c' },
  { id: 'p2', label: 'A photo of us, coming soon', sky: '#f3cd78', ground: '#c98d4e' },
  { id: 'p3', label: 'A photo of us, coming soon', sky: '#2b1f3a', ground: '#3f8a3e' },
  { id: 'p4', label: 'A photo of us, coming soon', sky: '#e86f8e', ground: '#7a2e2e' },
  { id: 'p5', label: 'A photo of us, coming soon', sky: '#13261f', ground: '#1f3a2c' },
  { id: 'p6', label: 'A photo of us, coming soon', sky: '#d97bd0', ground: '#3b7fb8' },
];
type Placeholder = (typeof PLACEHOLDERS)[number];

function PlaceholderArt({ p }: { p: Placeholder }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className="block aspect-square w-full">
      <rect width="40" height="40" fill={p.sky} />
      <rect y="28" width="40" height="12" fill={p.ground} />
      <circle cx="31" cy="9" r="4" fill="#fbf7ee" opacity="0.8" />
      <circle cx="16" cy="20" r="3" fill="#2a2419" opacity="0.55" />
      <rect x="13" y="23" width="6" height="8" rx="2" fill="#2a2419" opacity="0.55" />
      <circle cx="24" cy="20" r="3" fill="#2a2419" opacity="0.55" />
      <rect x="21" y="23" width="6" height="8" rx="2" fill="#2a2419" opacity="0.55" />
    </svg>
  );
}

/** A small viewer for the stand-ins (the real ones use the photo wall's viewer). */
function PlaceholderViewer({ p, onClose }: { p: Placeholder; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={p.label}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/80 p-6"
    >
      <figure className="w-full max-w-sm bg-[#fbf7ee] p-3 pb-10 shadow-2xl">
        <PlaceholderArt p={p} />
        <figcaption className="pt-3 text-center font-accent text-lg text-[#2a2419]">
          Photos coming soon
        </figcaption>
      </figure>
      <button
        ref={close}
        type="button"
        onClick={onClose}
        className="rounded-full border border-white/40 px-4 py-2 text-sm text-white"
      >
        Close ✕
      </button>
    </div>
  );
}

/**
 * String lights under the tent with polaroids pegged between the bulbs (ADR-0013/0015): a few
 * approved photos, a different handful each visit, or stand-ins until there are some. Shown
 * whether or not the photo wall is. Tapping one opens it. The bulbs glow softly (no blinking),
 * and hold still with reduced motion.
 */
export function Clothesline() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [stand, setStand] = useState<Placeholder | null>(null);

  useEffect(() => {
    let live = true;
    loadLine().then(
      (r) => live && setPhotos(r.photos),
      () => live && setPhotos([]),
    );
    return () => {
      live = false;
    };
  }, []);

  const items: (Photo | Placeholder)[] = photos?.length ? photos : PLACEHOLDERS;
  const real = !!photos?.length;
  const n = items.length;
  const bulbs = 11;
  return (
    <div className="relative w-full max-w-5xl" aria-label="Photos on the string lights">
      <svg
        aria-hidden
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 h-8 w-full overflow-visible"
      >
        <path
          d="M0 1 Q50 15 100 1"
          fill="none"
          stroke="var(--wd-color-text-muted)"
          strokeWidth="0.25"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Bulbs sit on the string between the photos, following its sag. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-8">
        {Array.from({ length: bulbs }, (_, i) => {
          const t = (i + 0.5) / bulbs;
          const y = 1 + 28 * t * (1 - t); // the string's curve (viewBox units, 0–10)
          return (
            <span
              key={i}
              className="wd-bulb absolute h-2.5 w-2 -translate-x-1/2 rounded-b-full sm:h-3 sm:w-2.5"
              style={{
                left: `${t * 100}%`,
                top: `${(y / 10) * 100}%`,
                animationDelay: `${(i * 0.7) % 3}s`,
              }}
            />
          );
        })}
      </div>
      <ul className="relative flex justify-center gap-2 overflow-hidden px-2 pt-1 sm:gap-4">
        {items.map((p, i) => {
          // Follow the sag of the string: lower in the middle.
          const t = n === 1 ? 0.5 : i / (n - 1);
          const drop = Math.round(20 * (1 - (2 * t - 1) ** 2));
          const isReal = real && 'credit' in p;
          const label = isReal
            ? (p as Photo).caption
              ? `Open photo: ${(p as Photo).caption}`
              : `Open photo from ${(p as Photo).credit}`
            : (p as Placeholder).label;
          return (
            <li key={p.id} className={i >= 4 ? 'hidden sm:block' : ''} style={{ marginTop: drop }}>
              <button
                type="button"
                onClick={() => (isReal ? setOpen(i) : setStand(p as Placeholder))}
                aria-label={label}
                className="group block origin-top"
                style={{ transform: `rotate(${tilt(p.id, 6)}deg)` }}
              >
                <span
                  aria-hidden
                  className="relative z-10 mx-auto -mb-2 block h-4 w-3 rounded-sm bg-[#c98d4e]"
                />
                <span className="block w-20 bg-[#fbf7ee] p-1.5 pb-4 shadow-lg transition group-hover:shadow-2xl sm:w-28 sm:p-2 sm:pb-6">
                  {isReal ? (
                    <img
                      src={src(p as Photo, 'thumb')}
                      alt=""
                      className="block aspect-square w-full bg-[#ddd3bd] object-cover"
                    />
                  ) : (
                    <PlaceholderArt p={p as Placeholder} />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open !== null && photos && (
        <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />
      )}
      {stand && <PlaceholderViewer p={stand} onClose={() => setStand(null)} />}
    </div>
  );
}
