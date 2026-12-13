'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useEffect, useRef, useState } from 'react';
import { loadLine, type Photo, src, tilt, creditOf } from './api';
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

/** One old-fashioned Edison bulb: brass cap, clear glass, a looped filament that glows. */
function Bulb({ delay }: { delay: number }) {
  return (
    <svg
      viewBox="0 0 12 20"
      aria-hidden
      className="gz-bulb-glow h-5 w-3"
      style={{ overflow: 'visible' }}
    >
      <rect
        x="3.5"
        y="0"
        width="5"
        height="5"
        rx="1"
        fill="#b8892f"
        stroke="#5a4214"
        strokeWidth="0.6"
      />
      <path d="M3.5 2h5M3.5 3.6h5" stroke="#6e5220" strokeWidth="0.5" />
      <path
        d="M6 5 C1.5 7 1 12 2.5 15 C3.5 18 8.5 18 9.5 15 C11 12 10.5 7 6 5 Z"
        fill="#ffe7a8"
        fillOpacity="0.28"
        stroke="#e9d39a"
        strokeWidth="0.6"
      />
      <path
        className="gz-bulb"
        style={{ animationDelay: `${delay}s` }}
        d="M5 7 V11 Q4 13 5 13.5 Q6 12 7 13.5 Q8 13 7 11 V7"
        fill="none"
        stroke="#ffcf6a"
        strokeWidth="0.9"
      />
      <circle
        className="gz-bulb"
        style={{ animationDelay: `${delay}s` }}
        cx="6"
        cy="12"
        r="4.5"
        fill="#ffd27a"
        opacity="0.22"
      />
    </svg>
  );
}

const SAG = 30; // px the cord droops in the middle of each swoop

/**
 * Edison-bulb string lights hanging under the tent in swoops, a photo pinned with a clothespin
 * at the bottom of each (ADR-0013/0015): a few approved photos, a different handful each visit,
 * or stand-ins until there are some. Printed as halftone like a newspaper picture; tapping one
 * opens it in full colour. Bulbs breathe slowly (no blinking) and hold still with reduced motion.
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
  return (
    <div className="relative mt-1 w-full max-w-xl" aria-label="Photos on the string lights">
      <ul className="flex">
        {items.slice(0, 4).map((p, i) => {
          const isReal = real && 'credit' in p;
          const label = isReal
            ? (p as Photo).caption
              ? `Open photo: ${(p as Photo).caption}`
              : `Open photo from ${creditOf(p as Photo)}`
            : (p as Placeholder).label;
          return (
            <li
              key={p.id}
              className={`relative flex flex-1 flex-col items-center ${i >= 3 ? 'hidden sm:flex' : ''}`}
            >
              {/* One swoop of twisted cord between two iron hooks. */}
              <svg
                aria-hidden
                viewBox="0 0 100 40"
                preserveAspectRatio="none"
                className="absolute inset-x-0 top-0 h-10 w-full overflow-visible"
              >
                <path
                  d={`M0 2 Q50 ${2 + SAG * 1.6} 100 2`}
                  fill="none"
                  stroke="#2b2416"
                  strokeWidth="2.6"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={`M0 2 Q50 ${2 + SAG * 1.6} 100 2`}
                  fill="none"
                  stroke="#8a7a52"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {[0.18, 0.36, 0.64, 0.82].map((t) => (
                <span
                  key={t}
                  aria-hidden
                  className="absolute -translate-x-1/2"
                  style={{ left: `${t * 100}%`, top: 2 + SAG * 3.2 * t * (1 - t) - 1 }}
                >
                  <Bulb delay={(i * 1.3 + t * 4) % 5} />
                </span>
              ))}
              <span
                aria-hidden
                className="absolute left-0 top-0 h-2 w-2 -translate-x-1/2 rounded-full border-2 border-[#6b6250]"
              />
              <button
                type="button"
                onClick={() => (isReal ? setOpen(i) : setStand(p as Placeholder))}
                aria-label={label}
                className="group relative mt-[18px] block origin-top"
                style={{ transform: `rotate(${tilt(p.id, 5)}deg)` }}
              >
                {/* A wooden clothespin on the cord. */}
                <span
                  aria-hidden
                  className="relative z-10 mx-auto -mb-2 block h-5 w-2.5 rounded-[2px] border border-[#5d4526] bg-[linear-gradient(90deg,#b8925c,#d9b47c,#a07a45)]"
                />
                <span className="gz-print block w-[5.6rem] bg-[#e9dfc4] p-1.5 pb-4 shadow-[2px_4px_0_rgba(0,0,0,.5),4px_10px_18px_rgba(0,0,0,.5)] transition group-hover:-translate-y-0.5 sm:w-28 sm:p-2 sm:pb-5">
                  <span className="gz-aged">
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
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <span
        aria-hidden
        className="absolute right-0 top-0 h-2 w-2 translate-x-1/2 rounded-full border-2 border-[#6b6250]"
      />
      {open !== null && photos && (
        <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />
      )}
      {stand && <PlaceholderViewer p={stand} onClose={() => setStand(null)} />}
    </div>
  );
}
