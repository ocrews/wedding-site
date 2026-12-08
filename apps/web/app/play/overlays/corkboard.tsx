'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useEffect, useState } from 'react';
import { loadPage, type Photo, src, tilt } from '../../_guest/photos/api';
import { PhotoViewer } from '../../_guest/photos/viewer';
import { Modal } from './modal';

/** The corkboard in the tent: the photo wall's photos, pinned up (ADR-0013). */
export function Corkboard({ onClose }: { onClose: () => void }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    loadPage(0).then(
      (p) => live && setPhotos(p.photos.filter((x) => x.status !== 'pending')),
      () => live && setPhotos([]),
    );
    return () => {
      live = false;
    };
  }, []);

  if (open !== null && photos)
    return <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />;
  return (
    <Modal title="Photo corkboard" onClose={onClose} wide>
      {!photos ? (
        <p className="text-muted">Loading…</p>
      ) : photos.length === 0 ? (
        <p className="text-muted">Nothing pinned up yet. Add photos on the website’s Photo wall!</p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 rounded-xl bg-[#c9a56b] p-3 sm:grid-cols-4">
          {photos.slice(0, 24).map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setOpen(i)}
                aria-label={p.caption ? `Open photo: ${p.caption}` : `Open photo from ${p.credit}`}
                className="relative block w-full bg-[#fbf7ee] p-1 pb-3 shadow-md"
                style={{ transform: `rotate(${tilt(p.id, 4)}deg)` }}
              >
                <span
                  aria-hidden
                  className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#c0392b]"
                />
                <img
                  src={src(p, 'thumb')}
                  alt=""
                  loading="lazy"
                  className="block aspect-square w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
