'use client';

/* eslint-disable @next/next/no-img-element -- gated images from our own API, not next/image */
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteMine, loadPage, type Photo, src, tilt, creditOf } from './api';
import { UploadSheet } from './upload-sheet';
import { PhotoViewer } from './viewer';
import { Manicule } from '../ornaments';

/** How many polaroids the row on the page shows; the rest are in "See all". */
const ROW = 12;

function Polaroid({ p, onOpen, row = false }: { p: Photo; onOpen: () => void; row?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="gz-mount block w-full bg-[#e9dfc4] p-2 pb-3 text-left text-[#2a2419] shadow-[2px_4px_0_rgba(0,0,0,.5),4px_10px_18px_rgba(0,0,0,.45)] transition hover:-translate-y-0.5 sm:p-2.5"
      style={{ transform: `rotate(${tilt(p.id, 1.6)}deg)` }}
    >
      <span className="gz-aged relative block">
        {/* Black paper photo corners hold the print, as in an old album. */}
        <span aria-hidden className="gz-pc left-0 top-0" />
        <span aria-hidden className="gz-pc right-0 top-0 -scale-x-100" />
        <span aria-hidden className="gz-pc bottom-0 left-0 -scale-y-100" />
        <span aria-hidden className="gz-pc bottom-0 right-0 -scale-100" />
        <img
          src={src(p, 'thumb')}
          alt={p.caption ?? `Photo from ${creditOf(p)}`}
          width={p.width}
          height={p.height}
          loading="lazy"
          className={`block w-full bg-[#ddd3bd] ${row ? 'aspect-square object-cover' : 'h-auto'}`}
        />
        {p.mine && p.status === 'pending' && (
          <span className="absolute top-2 left-2 rounded-full bg-[#0f241b] px-2 py-1 text-[11px] font-bold text-[#e0b04a]">
            Awaiting approval
          </span>
        )}
      </span>
      {p.caption && (
        <span className={`mt-2 block font-hand text-xl leading-tight ${row ? 'line-clamp-1' : ''}`}>
          {p.caption}
        </span>
      )}
      <span className="mt-0.5 block truncate text-xs text-[#6b6150]">— {creditOf(p)}</span>
    </button>
  );
}

/** Every photo, full screen: the staggered grid, 60 at a time. */
function Gallery({
  photos,
  hasMore,
  onMore,
  onOpen,
  onClose,
}: {
  photos: Photo[];
  hasMore: boolean;
  onMore: () => void;
  onOpen: (i: number) => void;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    close.current?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="All photos"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-0 z-50 overflow-y-auto bg-bg"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-bg/95 px-4 py-3 backdrop-blur">
        <h2 className="font-display text-2xl">All photos</h2>
        <button
          ref={close}
          type="button"
          onClick={onClose}
          className="rounded-full border border-line px-4 py-2 text-sm"
        >
          Close ✕
        </button>
      </div>
      <ul className="columns-2 gap-4 p-4 sm:columns-3 lg:columns-4 lg:gap-6 lg:p-8">
        {photos.map((p, i) => (
          <li key={p.id} className="mb-5 break-inside-avoid">
            <Polaroid p={p} onOpen={() => onOpen(i)} />
          </li>
        ))}
      </ul>
      {hasMore && (
        <div className="flex justify-center pb-10">
          <button
            type="button"
            onClick={onMore}
            className="rounded-full border border-line px-6 py-2.5"
          >
            Show more photographs
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The photo wall (ADR-0013): a row of polaroids to swipe through (so the page stays short however
 * many there are) and "See all" for every photo full screen. The household's own uploads are
 * marked while they wait for approval; an upload sheet and a viewer. Listens for `photos:open`.
 */
export function PhotoWall() {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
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
        <p className="text-muted">Pictures of us, and of you with us. Do add your own!</p>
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
        <p className="text-center text-muted">Developing the photographs…</p>
      ) : photos.length === 0 ? (
        <p className="py-10 text-center text-muted">No photographs yet. Be the first!</p>
      ) : (
        <>
          <ul
            className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-2 pb-6 sm:gap-6"
            aria-label="Photos (swipe for more)"
          >
            {photos.slice(0, ROW).map((p, i) => (
              <li key={p.id} className="w-40 shrink-0 snap-start sm:w-52">
                <Polaroid p={p} row onOpen={() => setOpen(i)} />
              </li>
            ))}
          </ul>
          {(photos.length > ROW || next !== null) && (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="inline-flex items-center gap-2 self-center px-2 py-2 text-lg italic text-accent hover:text-text"
            >
              <Manicule />
              See every photograph
            </button>
          )}
        </>
      )}
      {all && photos && (
        <Gallery
          photos={photos}
          hasMore={next !== null}
          onMore={() => void more()}
          onOpen={setOpen}
          onClose={() => setAll(false)}
        />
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
