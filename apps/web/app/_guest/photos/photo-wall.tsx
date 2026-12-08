'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useCallback, useEffect, useState } from 'react';
import { deleteMine, loadPage, type Photo, src, tilt } from './api';
import { UploadSheet } from './upload-sheet';
import { PhotoViewer } from './viewer';

/**
 * The photo wall (ADR-0013): approved photos as tilted polaroids in a staggered grid, the
 * household's own uploads marked while they wait for approval, an upload sheet and a viewer.
 * Listens for `photos:open` (the hero clothesline) to open a photo by id.
 */
export function PhotoWall() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  /** A photo opened from the clothesline that isn't loaded on the wall yet. */
  const [single, setSingle] = useState<Photo | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let live = true;
    loadPage(0).then(
      (p) => {
        if (!live) return;
        setPhotos(p.photos);
        setNext(p.next);
        setWaiting(p.waiting);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [tick]);

  // The clothesline in the hero opens photos here.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const photo = (e as CustomEvent<Photo>).detail;
      const at = photos?.findIndex((p) => p.id === photo.id) ?? -1;
      if (at >= 0) setOpen(at);
      else setSingle(photo);
    };
    window.addEventListener('photos:open', onOpen);
    return () => window.removeEventListener('photos:open', onOpen);
  }, [photos]);

  const more = async () => {
    if (next === null) return;
    const p = await loadPage(next);
    setPhotos((cur) => [...(cur ?? []), ...p.photos]);
    setNext(p.next);
  };

  const remove = async (p: Photo) => {
    if (!window.confirm('Delete this photo?')) return;
    await deleteMine(p.id);
    setOpen(null);
    reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted">Pictures of us, and of you with us. Add yours!</p>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-bold text-on-accent"
        >
          <span aria-hidden className="text-xl leading-none">
            +
          </span>
          Add your photos
        </button>
      </div>
      {waiting > 0 && (
        <p
          role="status"
          className="flex items-center gap-3 rounded-card border border-dashed border-accent px-4 py-3 text-sm text-muted"
        >
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />
          {waiting === 1 ? '1 of your photos is' : `${waiting} of your photos are`} waiting for the
          couple’s OK. Only your household sees {waiting === 1 ? 'it' : 'them'} until then.
        </p>
      )}
      {error ? (
        <p className="text-center text-muted">{error}</p>
      ) : !photos ? (
        <p className="text-center text-muted">Loading photos…</p>
      ) : photos.length === 0 ? (
        <p className="py-10 text-center text-muted">No photos yet. Be the first!</p>
      ) : (
        <ul className="columns-2 gap-4 sm:columns-3 lg:columns-4 lg:gap-6">
          {photos.map((p, i) => (
            <li key={p.id} className="mb-5 break-inside-avoid">
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="block w-full bg-[#fbf7ee] p-2 pb-3 text-left text-[#2a2419] shadow-lg transition hover:shadow-2xl sm:p-2.5"
                style={{ transform: `rotate(${tilt(p.id, 1.6)}deg)` }}
              >
                <span className="relative block">
                  <img
                    src={src(p, 'thumb')}
                    alt={p.caption ?? `Photo from ${p.credit}`}
                    width={p.width}
                    height={p.height}
                    loading="lazy"
                    className="block h-auto w-full bg-[#ddd3bd]"
                  />
                  {p.mine && p.status === 'pending' && (
                    <span className="absolute top-2 left-2 rounded-full bg-[#0f241b] px-2 py-1 text-[11px] font-bold text-[#e0b04a]">
                      Waiting for OK
                    </span>
                  )}
                </span>
                {p.caption && (
                  <span className="mt-2 block font-hand text-xl leading-tight">{p.caption}</span>
                )}
                <span className="mt-0.5 block text-xs text-[#6b6150]">— {p.credit}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {next !== null && (
        <button
          type="button"
          onClick={() => void more()}
          className="self-center rounded-full border border-line px-6 py-2.5"
        >
          Show more photos
        </button>
      )}
      {adding && (
        <UploadSheet
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      {single && <PhotoViewer photos={[single]} start={0} onClose={() => setSingle(null)} />}
      {open !== null && photos && (
        <PhotoViewer
          photos={photos}
          start={open}
          onClose={() => setOpen(null)}
          onDelete={(p) => void remove(p)}
        />
      )}
    </div>
  );
}
