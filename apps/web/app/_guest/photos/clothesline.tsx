'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useEffect, useState } from 'react';
import { loadLine, type Photo, src, tilt } from './api';

/**
 * A string of polaroids under the tent (ADR-0013): a few approved photos, a different handful
 * each visit. Tapping one scrolls to the photo wall and opens it there. Hidden until there's at
 * least one approved photo. Static (no swinging), so it's fine with reduced motion.
 */
export function Clothesline() {
  const [photos, setPhotos] = useState<Photo[]>([]);

  useEffect(() => {
    let live = true;
    loadLine().then(
      (r) => live && setPhotos(r.photos),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  if (!photos.length) return null;
  const n = photos.length;
  const open = (p: Photo) => {
    document.getElementById('photos')?.scrollIntoView({ behavior: 'smooth' });
    window.dispatchEvent(new CustomEvent('photos:open', { detail: p }));
  };
  return (
    <div className="relative w-full max-w-5xl" aria-label="Photos from the wall">
      <svg
        aria-hidden
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 h-8 w-full"
      >
        <path
          d="M0 1 Q50 15 100 1"
          fill="none"
          stroke="var(--wd-color-text-muted)"
          strokeWidth="0.25"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <ul className="relative flex justify-center gap-2 overflow-hidden px-2 pt-1 sm:gap-4">
        {photos.map((p, i) => {
          // Follow the sag of the string: lower in the middle.
          const t = n === 1 ? 0.5 : i / (n - 1);
          const drop = Math.round(20 * (1 - (2 * t - 1) ** 2));
          return (
            <li key={p.id} className={i >= 4 ? 'hidden sm:block' : ''} style={{ marginTop: drop }}>
              <button
                type="button"
                onClick={() => open(p)}
                aria-label={p.caption ? `Open photo: ${p.caption}` : `Open photo from ${p.credit}`}
                className="group block origin-top"
                style={{ transform: `rotate(${tilt(p.id, 6)}deg)` }}
              >
                <span
                  aria-hidden
                  className="relative z-10 mx-auto -mb-2 block h-4 w-3 rounded-sm bg-[#c98d4e]"
                />
                <span className="block w-20 bg-[#fbf7ee] p-1.5 pb-4 shadow-lg transition group-hover:shadow-2xl sm:w-28 sm:p-2 sm:pb-6">
                  <img
                    src={src(p, 'thumb')}
                    alt=""
                    className="block aspect-square w-full bg-[#ddd3bd] object-cover"
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
